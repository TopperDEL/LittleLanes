using System.Numerics;

namespace MagicCARpet.Contracts.Models;

// Forward and Reverse always refer to the order in which the endpoints were drawn.
public enum RoadDirection { TwoWay, Forward, Reverse }

public readonly record struct RoadSettings(RoadDirection Direction, int Lanes)
{
    public static RoadSettings Default => new(RoadDirection.TwoWay, 1);
    public int TotalLanes => Direction == RoadDirection.TwoWay ? Lanes * 2 : Lanes;

    public void Validate()
    {
        if (Lanes is < 1 or > 3 || !Enum.IsDefined(Direction))
            throw new ArgumentOutOfRangeException(nameof(RoadSettings));
    }
}

public sealed class Road
{
    public const float LaneWidth = 0.045f;
    public Node Start { get; }
    public Node End { get; }
    public RoadSettings Settings { get; internal set; }
    public float Length { get; }
    public float Width => Settings.TotalLanes * LaneWidth;
    public Vector3 Right { get; }
    public Vector3 Up { get; }

    internal Road(Node start, Node end, RoadSettings settings)
    {
        Start = start;
        End = end;
        Settings = settings;
        var delta = end.Position - start.Position;
        Length = delta.Length();
        if (Length < 0.001f || !float.IsFinite(Length))
            throw new ArgumentException("Road endpoints must be distinct and finite.");

        var forward = delta / Length;
        // A freely drawn road can be vertical, in which case there is no horizontal heading.
        var right = Vector3.Cross(forward, Vector3.UnitY);
        Right = right.LengthSquared() < 1e-8f ? Vector3.UnitX : Vector3.Normalize(right);
        Up = Vector3.Normalize(Vector3.Cross(Right, forward));
    }

    public Vector3 LaneOffset(Node from, int laneIndex)
    {
        if (from != Start && from != End)
            throw new ArgumentException("Node is not on this road.", nameof(from));
        if (laneIndex < 0 || laneIndex >= Settings.Lanes)
            throw new ArgumentOutOfRangeException(nameof(laneIndex));

        float offset = Settings.Direction == RoadDirection.TwoWay
            ? laneIndex + 0.5f
            : laneIndex - (Settings.Lanes - 1) * 0.5f;
        return Right * (offset * LaneWidth * (from == Start ? 1 : -1));
    }
}
