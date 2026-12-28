#nullable enable
using System;
using System.Collections.Generic;
using System.Numerics;
using MagicCARpet.Contracts.Models;
using StereoKit;

namespace MagicCARpet.Components;

internal sealed class RoadRenderer
{
    private static readonly Color Mint = Color.Hex(0x44fbd5ff).ToLinear();
    private static readonly Color Gold = Color.Hex(0xffbf36ff).ToLinear();
    private static readonly Color Blue = Color.Hex(0x358fefff).ToLinear();
    private readonly Mesh streets = new() { KeepData = false };
    private readonly Mesh marker = Mesh.GenerateCylinder(1, 1, Vec3.Up, 24);
    private readonly Material surface = Material.Unlit.Copy();
    private Graph? cached;
    private int version;
    private bool cachedShowSurface;

    public RoadRenderer() => surface.FaceCull = Cull.None;

    public void Draw(Graph graph, bool editing, Node? previous, Road? selected, bool showSurface)
    {
        if (graph.Roads.Count > 0 && (showSurface || editing))
        {
            if (graph != cached || graph.Version != version || cachedShowSurface != showSurface)
            {
                var geometry = new RoadMesh();
                geometry.Build(graph, streets, !showSurface);
                cached = graph;
                version = graph.Version;
                cachedShowSurface = showSurface;
            }

            streets.Draw(surface, Matrix.Identity);
        }

        if (!editing) return;
        if (selected != null)
        {
            var edge = selected.Right * (selected.Width * .5f);
            var first = selected.Start.Position + selected.Up * .002f;
            var last = selected.End.Position + selected.Up * .002f;
            Lines.Add(first - edge, last - edge, Mint, .003f);
            Lines.Add(first + edge, last + edge, Mint, .003f);
        }

        foreach (var node in graph.Nodes)
        {
            var active = node == previous;
            Disc(node.Position, active ? .029f : .020f, .002f, Color.White);
            Disc(node.Position, active ? .022f : .014f, .004f, active ? Gold : Blue);
        }
    }

    public void Preview(Vector3 position, Node? snapped, Node? previous, RoadSettings settings)
    {
        var end = snapped?.Position ?? position;
        var color = snapped == null ? Color.White : Mint;
        if (snapped != null)
        {
            Disc(end, .036f + .003f * MathF.Sin(Time.Totalf * 8), .006f, Mint);
            Disc(end, .023f, .008f, Blue);
        }
        Mesh.Sphere.Draw(Material.Unlit, Matrix.TS(end + Vector3.UnitY * .009f, .011f), color);
        if (previous == null || Vector3.DistanceSquared(previous.Position, end) < .0004f) return;

        var start = previous.Position;
        var forward = Vector3.Normalize(end - start);
        var right = Vector3.Cross(forward, Vector3.UnitY);
        right = right.LengthSquared() < 1e-8f ? Vector3.UnitX : Vector3.Normalize(right);
        var lift = Vector3.Cross(right, forward) * .002f;
        start += lift;
        end += lift;
        var mid = (start + end) * .5f;
        for (int i = 0; i < settings.TotalLanes; i++)
        {
            var lane = right * ((i - (settings.TotalLanes - 1) * .5f) * Road.LaneWidth);
            bool reverse = settings.Direction == RoadDirection.Reverse ||
                           (settings.Direction == RoadDirection.TwoWay && i < settings.Lanes);
            var arrow = forward * (reverse ? -.008f : .008f);
            Lines.Add(start + lane, end + lane, color, .0015f);
            Lines.Add(mid + lane + arrow, mid + lane - arrow + right * .008f, color, .0025f);
            Lines.Add(mid + lane + arrow, mid + lane - arrow - right * .008f, color, .0025f);
        }
    }

    private void Disc(Vector3 point, float size, float height, Color color) =>
        marker.Draw(Material.Unlit, Matrix.TS(point + Vector3.UnitY * height, new Vec3(size, .003f, size)), color);

    // Batch the road surface and all paint into one mesh. Only edits require another GPU upload.
    private sealed class RoadMesh
    {
        private static readonly Color32 Asphalt = Color.Hex(0x434d60ff).ToLinear();
        private static readonly Color32 Edge = Color.Hex(0x262f43ff).ToLinear();
        private static readonly Color32 White = Color.Hex(0xe4edf0ff).ToLinear();
        private static readonly Color32 Yellow = Color.Hex(0xffcf61ff).ToLinear();
        private readonly List<Vertex> vertices = [];
        private readonly List<uint> indices = [];

        public void Build(Graph graph, Mesh mesh, bool guides)
        {
            // Count physical roads on either end, including incoming one-way streets.
            var joints = new Dictionary<Node, List<Road>>();
            foreach (var node in graph.Nodes) joints[node] = [];
            foreach (var road in graph.Roads)
            {
                joints[road.Start].Add(road);
                joints[road.End].Add(road);
            }

            foreach (var road in graph.Roads)
            {
                var forward = (road.End.Position - road.Start.Position) / road.Length;
                if (!guides)
                {
                    var radius = road.Width * .5f;
                    var right = road.Right * radius;
                    var drop = -road.Up * .0025f;
                    Strip(road.Start.Position, road.End.Position, right, Asphalt);
                    Side(road.Start.Position - right, road.End.Position - right, drop - road.Right * .002f);
                    Side(road.Start.Position + right, road.End.Position + right, drop + road.Right * .002f);
                    Cap(road.Start.Position, right, -forward * radius, drop);
                    Cap(road.End.Position, right, forward * radius, drop);
                }

                // Stop markings before intersections, including where a wider road joins.
                var lift = road.Up * .0007f;
                var start = road.Start.Position + lift + forward * Trim(road, road.Start, joints[road.Start]);
                var end = road.End.Position + lift - forward * Trim(road, road.End, joints[road.End]);
                if (!guides)
                {
                    if (Vector3.Distance(start, end) > .12f)
                    {
                        if (joints[road.Start].Count >= 3) start = Crossing(road, start, forward);
                        if (joints[road.End].Count >= 3) end = Crossing(road, end, -forward);
                    }
                    Paint(road, start, end);
                }

                for (int i = 0; i < road.Settings.Lanes; i++)
                {
                    if (road.Settings.Direction != RoadDirection.Reverse)
                        Lane(start, end, road.LaneOffset(road.Start, i), road.Right, guides);
                    if (road.Settings.Direction != RoadDirection.Forward)
                        Lane(end, start, road.LaneOffset(road.End, i), -road.Right, guides);
                }
            }

            mesh.SetData(vertices.ToArray(), indices.ToArray());
        }

        // Acute forks need more unpainted space than right-angle junctions.
        private static float Trim(Road road, Node joint, List<Road> neighbours)
        {
            Vector3 Direction(Road r) => ((r.Start == joint ? r.End : r.Start).Position - joint.Position) / r.Length;
            var forward = Direction(road);
            float trim = 0;
            foreach (var other in neighbours)
            {
                if (other == road) continue;
                float dot = Math.Clamp(Vector3.Dot(forward, Direction(other)), 0, .98f);
                float extent = (other.Width + road.Width * dot) * .5f / MathF.Sqrt(1 - dot * dot);
                trim = Math.Max(trim, extent + .005f);
            }
            return Math.Min(trim, road.Length * .38f);
        }

        private Vector3 Crossing(Road road, Vector3 start, Vector3 forward)
        {
            int stripes = road.Settings.TotalLanes * 3;
            for (int i = 0; i < stripes; i++)
            {
                var center = start + road.Right * ((i - (stripes - 1) * .5f) * Road.LaneWidth / 3);
                Strip(center + forward * .003f, center + forward * .016f, road.Right * .004f, White);
            }
            return start + forward * .023f;
        }

        private void Paint(Road road, Vector3 start, Vector3 end)
        {
            var edge = road.Right * (road.Width * .5f - .003f);
            Strip(start + edge, end + edge, road.Right * .001f, White);
            Strip(start - edge, end - edge, road.Right * .001f, White);
            int count = Math.Max(1, (int)Math.Round(Vector3.Distance(start, end) / .04f));
            var step = (end - start) / count;
            for (int i = 1; i < road.Settings.TotalLanes; i++)
            {
                var offset = road.Right * ((i - road.Settings.TotalLanes * .5f) * Road.LaneWidth);
                bool center = road.Settings.Direction == RoadDirection.TwoWay && i == road.Settings.Lanes;
                for (int j = 0; j < count; j++)
                {
                    var p = start + offset + step * j;
                    Strip(p + step * .2f, p + step * .8f, road.Right * .0012f, center ? Yellow : White);
                }
            }
        }

        private void Lane(Vector3 start, Vector3 end, Vector3 offset, Vector3 right, bool guides)
        {
            if (guides)
                Strip(start + offset, end + offset, right * .0009f, Mint);

            var center = (start + end) * .5f + offset;
            var arrow = Vector3.Normalize(end - start) * Math.Min(.012f, Vector3.Distance(start, end) * .45f);
            Color32 color = guides ? Mint : White;
            Strip(center - arrow, center, right * .0022f, color);
            Triangle(center + arrow, center - right * .0075f, center + right * .0075f, color);
        }

        private void Side(Vector3 a, Vector3 b, Vector3 drop)
        {
            Triangle(a, b, b + drop, Edge);
            Triangle(b + drop, a + drop, a, Edge);
        }

        private void Cap(Vector3 center, Vector3 right, Vector3 outward, Vector3 drop)
        {
            var prev = right;
            var outer = 1 + .002f / right.Length();
            for (int i = 1; i <= 16; i++)
            {
                float angle = i * MathF.PI / 16;
                var next = right * MathF.Cos(angle) + outward * MathF.Sin(angle);
                Triangle(center, center + prev, center + next, Asphalt);
                Triangle(center + prev, center + next, center + next * outer + drop, Edge);
                Triangle(center + next * outer + drop, center + prev * outer + drop, center + prev, Edge);
                prev = next;
            }
        }

        private void Strip(Vector3 a, Vector3 b, Vector3 side, Color32 color)
        {
            Triangle(a - side, a + side, b + side, color);
            Triangle(b + side, b - side, a - side, color);
        }

        private void Triangle(Vector3 a, Vector3 b, Vector3 c, Color32 color)
        {
            uint index = (uint)vertices.Count;
            vertices.Add(new Vertex(a, Vec3.Up, Vec2.Zero, color));
            vertices.Add(new Vertex(b, Vec3.Up, Vec2.Zero, color));
            vertices.Add(new Vertex(c, Vec3.Up, Vec2.Zero, color));
            indices.Add(index);
            indices.Add(index + 1);
            indices.Add(index + 2);
        }
    }
}
