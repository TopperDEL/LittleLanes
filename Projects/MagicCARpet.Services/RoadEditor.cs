using MagicCARpet.Contracts.Models;
using System.Numerics;

namespace MagicCARpet.Services;

public enum Placement { Started, Added, Connected, SamePoint, AlreadyConnected }

public sealed class RoadEditor
{
    // One edit per pinch (or settings change), including the newly created endpoint if any.
    private readonly record struct Edit(Road Road, bool CreatedEnd, bool StartedStroke, RoadSettings? OldSettings);
    private readonly Stack<Edit> history = [];
    private bool pendingStart;
    public Graph Graph { get; } = new();
    public Node? Previous { get; private set; }
    public bool CanUndo => Previous != null || history.Count > 0;
    public const float SnapRadius = 0.06f;

    public Node? Snap(Vector3 point)
    {
        Node? nearest = null;
        float best = SnapRadius * SnapRadius;
        foreach (var node in Graph.Nodes)
        {
            float distance = Vector3.DistanceSquared(node.Position, point);
            if (distance > best) continue;
            best = distance;
            nearest = node;
        }
        return nearest;
    }

    public Road? PickRoad(Vector3 point)
    {
        Road? nearest = null;
        float best = float.MaxValue;
        foreach (var road in Graph.Roads)
        {
            var start = road.Start.Position;
            var direction = (road.End.Position - start) / road.Length;
            float t = Math.Clamp(Vector3.Dot(point - start, direction), 0, road.Length);
            float distance = Vector3.Distance(point, start + t * direction);
            if (distance > road.Width / 2 + 0.02f || distance >= best) continue;
            nearest = road;
            best = distance;
        }
        return nearest;
    }

    public Placement Place(Vector3 point, RoadSettings settings)
    {
        settings.Validate();
        var snapped = Snap(point);
        if (Previous != null && snapped == Previous) return Placement.SamePoint;
        var next = snapped ?? Graph.AddNode(Guid.NewGuid().ToString("N"), point);

        if (Previous == null)
        {
            Previous = next;
            pendingStart = true;
            return Placement.Started;
        }
        if (Graph.FindRoad(Previous, next) != null) return Placement.AlreadyConnected;

        var road = Graph.AddRoad(Previous, next, settings);
        history.Push(new Edit(road, snapped == null, pendingStart, null));
        pendingStart = false;
        Previous = next;
        return snapped == null ? Placement.Added : Placement.Connected;
    }

    public void Configure(Road road, RoadSettings settings)
    {
        if (road.Settings == settings) return;
        var old = road.Settings;
        Graph.Configure(road, settings);
        history.Push(new Edit(road, false, false, old));
    }

    public void EndStroke()
    {
        if (Previous != null) Graph.RemoveIsolatedNode(Previous);
        Previous = null;
        pendingStart = false;
    }

    public void Undo()
    {
        // A single pinch at the beginning of a stroke has no road to undo yet.
        if (pendingStart)
        {
            EndStroke();
            return;
        }
        if (!history.TryPop(out var edit)) return;
        if (edit.OldSettings is { } settings)
        {
            Graph.Configure(edit.Road, settings);
            return;
        }
        Graph.RemoveRoad(edit.Road);
        if (edit.CreatedEnd) Graph.RemoveIsolatedNode(edit.Road.End);
        Previous = edit.Road.Start;
        pendingStart = edit.StartedStroke;
    }
}
