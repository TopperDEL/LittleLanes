using System.Numerics;

namespace MagicCARpet.Services;

// The plane is horizontal in tracking space. A pinch near its surface can be
// traced directly, or the hand can aim at a distant part of the rug.
public static class CarpetPlane
{
    public static Vector3? Project(Vector3 origin, Vector3 direction, float height)
    {
        if (direction.Y >= -0.02f) return null;
        float distance = (height - origin.Y) / direction.Y;
        if (distance is <= 0 or > 5 || !float.IsFinite(distance)) return null;
        var point = origin + direction * distance;
        return float.IsFinite(point.LengthSquared()) ? point with { Y = height } : null;
    }

    public static Vector3? Target(Vector3 pinch, Vector3 origin, Vector3 direction, float height)
        => MathF.Abs(pinch.Y - height) < 0.12f
            ? pinch with { Y = height }
            : Project(origin, direction, height);
}
