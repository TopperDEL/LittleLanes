using MagicCARpet.Contracts.Models;
using System.Numerics;

namespace MagicCARpet.Services;

public static class DemoTown
{
    // A compact practice layout with two loops, a shared junction and a one-way street.
    public static RoadEditor Create(Vector3 center, Vector3 forward)
    {
        var editor = new RoadEditor();
        var right = Vector3.Cross(forward, Vector3.UnitY);
        Vector3 Point(float x, float z) => center + right * x + forward * z;

        var a = Point(-0.49f, -0.22f);
        var b = Point(0, -0.22f);
        var c = Point(0.45f, -0.22f);
        var d = Point(0.54f, 0.14f);
        var e = Point(0.38f, 0.30f);
        var f = Point(0, 0.30f);
        var g = Point(-0.38f, 0.30f);
        var h = Point(-0.54f, 0.14f);
        var junction = Point(0, 0.04f);

        foreach (var point in new[] { a, b, c, d, e, f, g, h, a })
            editor.Place(point, RoadSettings.Default);
        editor.EndStroke();
        foreach (var point in new[] { b, junction, f })
            editor.Place(point, RoadSettings.Default);
        editor.EndStroke();
        foreach (var point in new[] { h, junction, d })
            editor.Place(point, new RoadSettings(RoadDirection.Forward, 2));
        editor.EndStroke();
        return editor;
    }
}
