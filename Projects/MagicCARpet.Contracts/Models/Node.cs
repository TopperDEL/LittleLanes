using System.Numerics;

namespace MagicCARpet.Contracts.Models;

public sealed class Node
{
    internal Node(string id, Vector3 position)
    {
        Id = id;
        Position = position;
    }

    public string Id { get; }
    public Vector3 Position { get; }
    internal List<RoadExit> Exits { get; } = [];
    public IReadOnlyList<RoadExit> Connections => Exits;
}

public readonly record struct RoadExit(Node Target, Road Road)
{
    public float Length => Road.Length;
}
