using System.Numerics;

namespace MagicCARpet.Contracts.Models;

public sealed class Graph
{
    private readonly List<Node> nodes = [];
    private readonly List<Road> roads = [];

    public IReadOnlyList<Node> Nodes => nodes;
    public IReadOnlyList<Road> Roads => roads;
    public int Version { get; private set; }

    public Node AddNode(string id, Vector3 position)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(id);
        if (nodes.Any(n => n.Id == id) || !float.IsFinite(position.LengthSquared()))
            throw new ArgumentException("Expected a unique id and a finite position.");

        var node = new Node(id, position);
        nodes.Add(node);
        Version++;
        return node;
    }

    public Road? FindRoad(Node a, Node b) => roads.Find(r =>
        (r.Start == a && r.End == b) || (r.End == a && r.Start == b));

    public Road AddRoad(Node start, Node end, RoadSettings settings)
    {
        settings.Validate();
        if (!nodes.Contains(start) || !nodes.Contains(end) || FindRoad(start, end) != null)
            throw new ArgumentException("Expected two nodes in this graph without a connecting road.");

        var road = new Road(start, end, settings);
        roads.Add(road);
        Connect(road);
        Version++;
        return road;
    }

    public void Configure(Road road, RoadSettings settings)
    {
        settings.Validate();
        if (!roads.Contains(road))
            throw new ArgumentException("Unknown road.", nameof(road));
        if (road.Settings == settings) return;

        Disconnect(road);
        road.Settings = settings;
        Connect(road);
        Version++;
    }

    public void RemoveRoad(Road road)
    {
        if (!roads.Remove(road)) return;
        Disconnect(road);
        Version++;
    }

    public bool RemoveIsolatedNode(Node node)
    {
        if (roads.Any(r => r.Start == node || r.End == node) || !nodes.Remove(node))
            return false;
        Version++;
        return true;
    }

    private static void Connect(Road road)
    {
        if (road.Settings.Direction != RoadDirection.Reverse)
            road.Start.Exits.Add(new RoadExit(road.End, road));
        if (road.Settings.Direction != RoadDirection.Forward)
            road.End.Exits.Add(new RoadExit(road.Start, road));
    }

    private static void Disconnect(Road road)
    {
        road.Start.Exits.RemoveAll(e => e.Road == road);
        road.End.Exits.RemoveAll(e => e.Road == road);
    }
}
