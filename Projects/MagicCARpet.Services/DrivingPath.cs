using MagicCARpet.Contracts.Models;
using System.Numerics;

namespace MagicCARpet.Services;

internal readonly record struct CarPose(Vector3 Position, Vector3 Forward)
{
    // Two spheres cover a 55 x 28 mm body including its corners, while leaving
    // clearance for traffic on the neighbouring 45 mm lane.
    public bool Overlaps(CarPose other)
    {
        const float spacing = 0.042f;
        const float halfOffset = 0.01375f;
        var delta = Position - other.Position;
        if (delta.LengthSquared() > 0.07f * 0.07f) return false;

        var a = Forward * halfOffset;
        var b = other.Forward * halfOffset;
        return (delta + a + b).LengthSquared() < spacing * spacing
            || (delta + a - b).LengthSquared() < spacing * spacing
            || (delta - a + b).LengthSquared() < spacing * spacing
            || (delta - a - b).LengthSquared() < spacing * spacing;
    }
}

/// <summary>A lane-centred route sampled by travelled distance, in metres.</summary>
internal sealed class DrivingPath
{
    private readonly List<(float Distance, CarPose Pose)> _samples = [];
    public float Length => _samples[^1].Distance;

    public DrivingPath(List<Node> nodes, double laneFraction)
    {
        var previous = new Segment(nodes, 0, laneFraction);
        Add(previous.From, previous.Direction);
        for (int i = 1; i < nodes.Count - 1; i++)
        {
            var next = new Segment(nodes, i, laneFraction);
            AddTurn(previous, next);
            previous = next;
        }
        Add(previous.To, previous.Direction);
    }

    private readonly struct Segment
    {
        public readonly Vector3 From, To, Direction;
        public readonly float Trim;

        public Segment(List<Node> nodes, int i, double laneFraction)
        {
            var from = nodes[i];
            var to = nodes[i + 1];
            var road = from.Connections.First(c => c.Target == to).Road;
            Direction = Vector3.Normalize(to.Position - from.Position);

            // Stay in the same relative lane on a straight. Turn from the leftmost
            // or rightmost lane so opposite left turns don't block each other.
            var lane = (int)(laneFraction * road.Settings.Lanes);
            if (road.Settings.Lanes > 1)
            {
                float turn = i + 2 < nodes.Count
                    ? Vector3.Cross(Direction, Vector3.Normalize(nodes[i + 2].Position - to.Position)).Y : 0;
                if (MathF.Abs(turn) < 0.3f && i > 0)
                    turn = Vector3.Cross(Vector3.Normalize(from.Position - nodes[i - 1].Position), Direction).Y;
                if (turn >= 0.3f) lane = 0;
                if (turn <= -0.3f) lane = road.Settings.Lanes - 1;
            }
            var offset = road.LaneOffset(from, lane);
            From = from.Position + offset;
            To = to.Position + offset;
            Trim = Math.Min(road.Length * 0.45f, offset.Length() + 0.045f);
        }
    }

    private void AddTurn(Segment incoming, Segment outgoing)
    {
        // Trim both straights, then join them with a cubic Bézier tangent to both lanes.
        var a = incoming.To - incoming.Trim * incoming.Direction;
        var d = outgoing.From + outgoing.Trim * outgoing.Direction;
        float control = Vector3.Distance(a, d) * 0.39f;
        var b = a + control * incoming.Direction;
        var c = d - control * outgoing.Direction;
        Add(a, incoming.Direction);
        for (int i = 1; i <= 12; i++)
        {
            float t = i / 12f, s = 1 - t;
            var point = s*s*s*a + 3*s*s*t*b + 3*s*t*t*c + t*t*t*d;
            var tangent = s*s*(b-a) + 2*s*t*(c-b) + t*t*(d-c);
            Add(point, UnitOr(tangent, outgoing.Direction));
        }
    }

    private void Add(Vector3 position, Vector3 direction)
    {
        var pose = new CarPose(position, direction);
        float distance = _samples.Count == 0 ? 0
            : Length + Vector3.Distance(_samples[^1].Pose.Position, position);
        if (_samples.Count > 0 && distance <= Length)
            _samples[^1] = (Length, pose);
        else
            _samples.Add((distance, pose));
    }

    public CarPose At(float distance)
    {
        if (distance >= Length) return _samples[^1].Pose;
        int low = 0, high = _samples.Count - 1;
        while (high - low > 1)
        {
            int middle = (low + high) / 2;
            if (_samples[middle].Distance < distance) low = middle;
            else high = middle;
        }
        var a = _samples[low];
        var b = _samples[high];
        var t = (distance - a.Distance) / (b.Distance - a.Distance);
        return new CarPose(Vector3.Lerp(a.Pose.Position, b.Pose.Position, t),
            UnitOr(Vector3.Lerp(a.Pose.Forward, b.Pose.Forward, t), b.Pose.Forward));
    }

    private static Vector3 UnitOr(Vector3 vector, Vector3 fallback)
        => vector.LengthSquared() < 1e-12f ? fallback : Vector3.Normalize(vector);
}
