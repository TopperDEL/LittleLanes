using MagicCARpet.Contracts.Models;
using MagicCARpet.Services;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using System.Numerics;

namespace MagicCARpet.Tests;

[TestClass]
public sealed class TrafficTests
{
    private static readonly RoadSettings OneWay = new(RoadDirection.Forward, 1);

    [TestMethod]
    public void ShortestPathUsesDistanceAndCannotEnterOneWayRoadBackwards()
    {
        var g = new Graph();
        var a = g.AddNode("a", Vector3.Zero);
        var b = g.AddNode("b", Vector3.UnitX);
        var c = g.AddNode("c", Vector3.UnitX * 2);
        var detour = g.AddNode("d", Vector3.UnitZ);
        var island = g.AddNode("island", Vector3.UnitY);
        g.AddRoad(a, detour, OneWay);
        g.AddRoad(detour, c, OneWay);
        g.AddRoad(a, b, OneWay);
        g.AddRoad(c, b, new(RoadDirection.Reverse, 1));
        var planner = new PathFinderService();

        CollectionAssert.AreEqual(new[] { a, b, c }, planner.FindShortestPath(a, c, g.Nodes));
        Assert.IsEmpty(planner.FindShortestPath(c, a, g.Nodes));
        Assert.IsEmpty(planner.FindShortestPath(a, island, g.Nodes));
        CollectionAssert.AreEqual(new[] { a }, planner.FindShortestPath(a, a, g.Nodes));
    }

    [TestMethod]
    public void IsolatedNodesDoNotSpawnTraffic()
    {
        var g = new Graph();
        g.AddNode("a", Vector3.Zero);
        var traffic = new TrafficSimulation(g, 42);
        traffic.Step(1);
        Assert.IsEmpty(traffic.Cars);
    }

    [TestMethod]
    public void CarsUseAllThreeLanesInReversedDrawingDirection()
    {
        var g = new Graph();
        var a = g.AddNode("a", Vector3.Zero);
        var b = g.AddNode("b", Vector3.UnitX);
        g.AddRoad(a, b, new(RoadDirection.Reverse, 3));
        var traffic = new TrafficSimulation(g, 31);
        var lanes = new HashSet<int>();

        Assert.AreEqual(b.Position.X, traffic.Cars.Single().Position.X);
        for (int i = 0; i < 600; i++)
        {
            traffic.Step(0.1f);
            foreach (var car in traffic.Cars)
            {
                Assert.AreEqual(-Vector3.UnitX, car.Forward);
                var index = car.Position.Z / Road.LaneWidth;
                Assert.AreEqual(MathF.Round(index), index, 1e-5f);
                lanes.Add((int)MathF.Round(index));
            }
        }
        CollectionAssert.AreEquivalent(new[] { -1, 0, 1 }, lanes.ToArray());
        Assert.IsGreaterThan(8, traffic.CompletedTrips);
    }

    [TestMethod]
    public void CarCanTurnContinuouslyAcrossASharedNode()
    {
        var g = new Graph();
        var a = g.AddNode("a", Vector3.Zero);
        var b = g.AddNode("b", new(0.45f, 0, 0));
        var c = g.AddNode("c", new(0.45f, 0, -0.45f));
        g.AddRoad(a, b, OneWay);
        g.AddRoad(b, c, OneWay);
        var traffic = new TrafficSimulation(g, 8);
        var entering = new Dictionary<int, Vector3>();
        var turning = new HashSet<int>();

        for (int i = 0; i < 60 * 20; i++)
        {
            traffic.Step(1f / 60);
            foreach (var car in traffic.Cars)
            {
                if (entering.TryGetValue(car.Id, out var previous))
                {
                    Assert.IsTrue(Vector3.Distance(previous, car.Position) < 0.004f);
                    if (car.Forward.X > 0.3f && car.Forward.Z < -0.3f) turning.Add(car.Id);
                    if (car.Position.Z < -0.2f && turning.Contains(car.Id)) return;
                }
                else if (car.Position.X > 0.1f) continue;
                entering[car.Id] = car.Position;
            }
        }
        Assert.Fail("No car followed both connected sections through the bend.");
    }

    [TestMethod]
    [DataRow(1, 19)]
    [DataRow(2, 15)]
    [DataRow(3, 12)]
    public void BusyCrossingYieldsWithoutOverlappingOrStalling(int lanes, int seed)
    {
        var g = new Graph();
        var centre = g.AddNode("centre", Vector3.Zero);
        foreach (var direction in new[] { Vector3.UnitX, Vector3.UnitZ, -Vector3.UnitX, -Vector3.UnitZ })
        {
            var edge = g.AddNode(g.Nodes.Count.ToString(), direction * 0.5f);
            g.AddRoad(edge, centre, new(RoadDirection.TwoWay, lanes));
        }
        var traffic = new TrafficSimulation(g, seed);
        bool braking = false;
        int peak = 0;
        int spawned = 0;
        for (int i = 0; i < 60 * 90; i++)
        {
            traffic.Step(1f / 60);
            var cars = traffic.Cars;
            peak = Math.Max(peak, cars.Count);
            spawned = Math.Max(spawned, cars[^1].Id + 1);
            for (int j = 0; j < cars.Count; j++)
            {
                braking |= cars[j].Braking;
                for (int k = 0; k < j; k++)
                    AssertClear(cars[j], cars[k]);
            }
        }
        Assert.IsTrue(braking);
        Assert.IsGreaterThan(3, peak);
        Assert.IsGreaterThan(20, traffic.CompletedTrips);
        Assert.AreEqual(spawned, traffic.CompletedTrips + traffic.Cars.Count);
    }

    private static void AssertClear(Car a, Car b)
    {
        for (int i = -1; i <= 1; i += 2)
        for (int j = -1; j <= 1; j += 2)
        {
            var first = a.Position + i * 0.01375f * a.Forward;
            var second = b.Position + j * 0.01375f * b.Forward;
            Assert.IsTrue(Vector3.Distance(first, second) >= 0.04f);
        }
    }

    [TestMethod]
    public void DirectedLoopWithVerticalSectionsRunsAndCapsTrackingPauses()
    {
        var g = new Graph();
        var a = g.AddNode("a", Vector3.Zero);
        var b = g.AddNode("b", Vector3.UnitY);
        var c = g.AddNode("c", Vector3.UnitX);
        g.AddRoad(a, b, OneWay);
        g.AddRoad(b, c, OneWay);
        g.AddRoad(c, a, OneWay);
        var traffic = new TrafficSimulation(g, 1);
        var first = traffic.Cars.Single();
        var start = first.Position;
        traffic.Step(3600);
        Assert.IsTrue(Vector3.Distance(start, first.Position) < 0.06f);

        for (int i = 0; i < 600; i++)
        {
            traffic.Step(0.1f);
            foreach (var car in traffic.Cars)
            {
                Assert.IsTrue(float.IsFinite(car.Position.LengthSquared()));
                Assert.AreEqual(1f, car.Forward.Length(), 1e-5f);
            }
        }
        Assert.IsGreaterThan(4, traffic.CompletedTrips);
    }
}
