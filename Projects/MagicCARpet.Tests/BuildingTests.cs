using MagicCARpet.Contracts.Models;
using MagicCARpet.Services;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using System.Numerics;

namespace MagicCARpet.Tests;

[TestClass]
public sealed class BuildingTests
{
    private static readonly Vector3 A = Vector3.Zero;
    private static readonly Vector3 B = new(.4f, 0, 0);
    private static readonly Vector3 C = new(.4f, 0, .35f);
    private static readonly Vector3 D = new(.78f, 0, 0);

    [TestMethod]
    public void PinchFromANewStreetJoinsAnExistingWaypointAndCanBeUndone()
    {
        var session = new PlaySession();
        session.Build();
        var editor = session.Editor;
        session.Pinch(A);
        session.Pinch(B);
        var junction = editor.Previous!;
        session.Pinch(C);
        editor.EndStroke();
        session.Pinch(D);
        Assert.AreEqual(2, editor.Graph.Roads.Count);
        Assert.AreEqual(Placement.Connected, session.Pinch(B + new Vector3(.02f, .01f, 0)));
        Assert.AreSame(junction, editor.Previous);
        Assert.HasCount(4, editor.Graph.Nodes);
        Assert.HasCount(3, junction.Connections);
        var path = new PathFinderService().FindShortestPath(editor.Snap(D)!, editor.Snap(A)!, editor.Graph.Nodes);
        Assert.HasCount(3, path);
        Assert.AreSame(junction, path[1]);
        session.Undo();
        Assert.AreEqual(D, editor.Previous!.Position);
        Assert.HasCount(2, junction.Connections);
        session.Undo();
        Assert.HasCount(3, editor.Graph.Nodes);
        Assert.IsNull(editor.Previous);
    }

    [TestMethod]
    public void SnappingPicksClosestPointAndDoesNotCreateDuplicateOrZeroLengthSegments()
    {
        var e = new RoadEditor();
        var settings = RoadSettings.Default;
        e.Place(A, settings);
        Assert.AreEqual(Placement.SamePoint, e.Place(new(.01f, 0, 0), settings));
        e.Place(new(.09f, 0, 0), settings);
        var end = e.Previous;
        Assert.AreSame(end, e.Snap(new(.055f, 0, 0)));
        Assert.AreEqual(Placement.AlreadyConnected, e.Place(A, settings));
        Assert.AreSame(end, e.Previous);
        Assert.HasCount(2, e.Graph.Nodes);
        Assert.HasCount(1, e.Graph.Roads);
    }

    [TestMethod]
    public void ClosingAndUndoingALoopPreservesExistingEndpoints()
    {
        var e = new RoadEditor();
        foreach (var point in new[] { A, B, C, A }) e.Place(point, RoadSettings.Default);
        Assert.HasCount(3, e.Graph.Roads);
        Assert.HasCount(3, e.Graph.Nodes);
        e.EndStroke();
        e.Undo();
        Assert.AreEqual(C, e.Previous!.Position);
        Assert.HasCount(3, e.Graph.Nodes);
        Assert.HasCount(2, e.Graph.Roads);
        e.Undo();
        Assert.HasCount(2, e.Graph.Nodes);
        e.Undo();
        e.EndStroke();
        Assert.IsEmpty(e.Graph.Nodes);
        Assert.IsFalse(e.CanUndo);
    }

    [TestMethod]
    public void ReconfigureSelectedSegmentUpdatesRoutingAndUndoKeepsTheBrush()
    {
        var session = new PlaySession();
        session.Build();
        session.Pinch(A);
        session.Pinch(B);
        session.Pinch(C);
        session.SelectRoad();
        session.Pinch((A + B) / 2);
        var road = session.Editor.Graph.Roads[0];
        Assert.AreSame(road, session.Selected);
        session.SetSettings(new(RoadDirection.Reverse, 2));
        Assert.IsEmpty(road.Start.Connections);
        Assert.HasCount(2, road.End.Connections);
        Assert.AreEqual(2 * Road.LaneWidth, road.Width);
        Assert.AreEqual(Vector3.Zero, road.LaneOffset(road.End, 0) + road.LaneOffset(road.End, 1));
        Assert.AreEqual(RoadSettings.Default, session.Brush);
        session.Undo();
        Assert.AreEqual(RoadSettings.Default, road.Settings);
        Assert.HasCount(1, road.Start.Connections);
        Assert.HasCount(2, road.End.Connections);
        Assert.IsNull(session.Selected);
    }

    [TestMethod]
    public void OpposingLanesUseTheRightSideWithConsistentSpacing()
    {
        var g = new Graph();
        var a = g.AddNode("a", A);
        var b = g.AddNode("b", -Vector3.UnitZ);
        var road = g.AddRoad(a, b, new(RoadDirection.TwoWay, 3));
        Assert.AreEqual(.27f, road.Width, 1e-6f);
        Assert.AreEqual(Vector3.UnitX * Road.LaneWidth / 2, road.LaneOffset(a, 0));
        Assert.AreEqual(-road.LaneOffset(a, 2), road.LaneOffset(b, 2));
        Assert.AreEqual(Road.LaneWidth, (road.LaneOffset(b, 1) - road.LaneOffset(b, 0)).Length(), 1e-6f);
        Assert.Throws<ArgumentOutOfRangeException>(() => g.Configure(road, new(RoadDirection.Forward, 0)));
        Assert.Throws<ArgumentException>(() => g.AddRoad(a, a, RoadSettings.Default));
        Assert.Throws<ArgumentException>(() => g.AddRoad(b, a, RoadSettings.Default));
        Assert.HasCount(1, b.Connections);
    }

    [TestMethod]
    public void DrivingIgnoresPinchesAndReenteringBuilderStartsFreshStroke()
    {
        var s = new PlaySession();
        s.Pinch(A);
        Assert.IsEmpty(s.Editor.Graph.Nodes);
        s.Build();
        s.Pinch(A);
        s.Drive();
        Assert.IsNull(s.Traffic);
        Assert.IsEmpty(s.Editor.Graph.Nodes);
        s.Build();
        s.Pinch(A);
        s.Pinch(B);
        s.Drive();
        Assert.HasCount(1, s.Traffic!.Cars);
        s.Pinch(C);
        Assert.HasCount(2, s.Editor.Graph.Nodes);
        s.Build();
        Assert.IsNull(s.Traffic);
        s.Pinch(D);
        Assert.HasCount(1, s.Editor.Graph.Roads);
        s.Drive();
        Assert.HasCount(2, s.Editor.Graph.Nodes);
    }

    [TestMethod]
    public void CarpetCanBeTracedNearTheHandOrAtDistanceButNeverBehindTheUser()
    {
        var hand = new Vector3(.1f, 1, .2f);
        var aim = Vector3.Normalize(new Vector3(0, -1, -1));
        var projected = CarpetPlane.Target(hand, hand, aim, .3f);
        Assert.IsTrue(Vector3.Distance(projected!.Value, new(.1f, .3f, -.5f)) < .00001f);
        Assert.AreEqual(new Vector3(.1f, .95f, .2f), CarpetPlane.Target(hand, hand, aim, .95f));
        Assert.IsNull(CarpetPlane.Project(hand, Vector3.UnitY, 0));
        Assert.IsNull(CarpetPlane.Project(hand, Vector3.UnitZ, 0));
        Assert.IsNull(CarpetPlane.Project(hand, aim, 2));
        Assert.IsNull(CarpetPlane.Project(hand, -Vector3.UnitY, -10));
    }

    [TestMethod]
    public void ExampleIsConnectedEditableAndCompletesTrips()
    {
        var e = DemoTown.Create(new(.5f, .6f, .7f), Vector3.UnitX);
        Assert.IsNull(e.Previous);
        Assert.HasCount(9, e.Graph.Nodes);
        Assert.HasCount(12, e.Graph.Roads);
        Assert.IsTrue(e.Graph.Nodes.All(n => n.Position.Y == .6f));
        Assert.IsTrue(e.Graph.Roads.Any(r => r.Settings == new RoadSettings(RoadDirection.Forward, 2)));
        var traffic = new TrafficSimulation(e.Graph, 12);
        for (int i = 0; i < 1800; i++) traffic.Step(1f / 60);
        Assert.IsGreaterThan(10, traffic.CompletedTrips);
        e.Place(e.Graph.Nodes[0].Position, RoadSettings.Default);
        e.Place(D, RoadSettings.Default);
        Assert.HasCount(13, e.Graph.Roads);
    }
}
