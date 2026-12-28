#nullable enable
using System;
using System.Numerics;
using MagicCARpet.Contracts.Models;
using MagicCARpet.Helper;
using MagicCARpet.Services;
using StereoKit;

namespace MagicCARpet.Components;

internal sealed partial class CarpetGame
{
    private PlaySession session = new();
    private readonly RoadRenderer roads = new();
    private readonly CarRenderer cars = new();
    private readonly PassthroughFBExt passthrough;
    private readonly bool desktop = Backend.XRType is BackendXRType.None or BackendXRType.Simulator;
    private readonly Pose desktopView = new(new Vec3(0, .94f, .84f), Quat.LookAt(new Vec3(0, .94f, .84f), Vec3.Zero));
    private readonly Material grid = new("floor.hlsl");
    private readonly Vector3?[] cursors = new Vector3?[2];
    private Pose panel;
    private bool initialized;
    private float aspect;
    private readonly bool startDemo;
    private bool showSurface = true;
    private bool freehand;
    private float height;
    private float speed = 1;
    private float ignoreUntil;
    private string? feedback;
    private float feedbackUntil;

    public CarpetGame(PassthroughFBExt passthrough, bool startDemo)
    {
        this.passthrough = passthrough;
        this.startDemo = startDemo;
        UI.ColorScheme = Color.Hex(0x087681ff);
        UI.SetThemeColor(UIColor.Background, Color.Hex(0x182940ff));
        UI.SetThemeColor(UIColor.Common, Color.Hex(0x2d4863ff));
        if (desktop)
        {
            Renderer.SkyboxVisible = false;
            Renderer.SetFOV(54);
            Renderer.ClearColor = Color.Hex(0xb4d8c6ff).ToLinear();
        }
    }

    private static Vec3 Heading()
    {
        var direction = Input.Head.Forward;
        direction.y = 0;
        return direction.MagnitudeSq < .001f ? Vec3.Forward : direction.Normalized;
    }

    private void PositionPanel()
    {
        var view = desktop ? desktopView : Input.Head;
        var at = desktop
            ? view.position + view.Forward * .6f - view.Right * .30f + view.Up * .19f
            : view.position + Heading() * .52f - Vec3.Cross(Heading(), Vec3.Up) * .18f - Vec3.Up * .07f;
        panel = new Pose(at, desktop ? view.orientation * Quat.FromAngles(0, 180, 0)
                                     : Quat.LookAt(at, view.position));
    }

    private void Demo()
    {
        var forward = desktop ? Vec3.Forward : Heading();
        var center = desktop ? new Vec3(.29f, 0, 0) : Input.Head.position + forward * 1.05f;
        center.y = height;
        session.StartDemo(center, forward);
    }

    public void Step()
    {
        if (desktop && AppWindow.Main is { Height: > 0, Width: > 0 } window)
        {
            float ratio = (float)window.Width / window.Height;
            if (ratio != aspect)
            {
                aspect = ratio;
                // Keep both the toolbar and the example visible in narrower windows.
                Renderer.SetFOV(2 * MathF.Atan(MathF.Tan(27 * MathF.PI / 180) * MathF.Max(1, 1.6f / ratio)) * 180 / MathF.PI);
            }
        }

        // Wait for the first tracked head pose before placing any world-space UI.
        if (!initialized)
        {
            if (desktop)
                Renderer.CameraRoot = Input.Head.ToMatrix().Inverse * desktopView.ToMatrix();
            PositionPanel();
            if (startDemo) Demo();
            initialized = true;
        }

        if (desktop || (!passthrough.Enabled && Device.DisplayBlend == DisplayBlend.Opaque))
            Mesh.Cube.Draw(grid, Matrix.TS(0, -.055f, 0, new Vec3(15, .1f, 15)));

        Menu();
        if (session.Traffic is { } traffic)
        {
            if (!session.Paused) traffic.Step(Time.Stepf * speed);
            foreach (var car in traffic.Cars) cars.Draw(car);
        }

        if (Time.Totalf >= ignoreUntil && ((session.Editing && page == Page.Main) || page == Page.Height))
        {
            if (desktop)
            {
                var ray = Input.Mouse.Ray;
                if (Input.Mouse.available && !overPanel)
                    Point(CarpetPlane.Project(ray.position, ray.direction, height),
                        Input.Key(Key.MouseLeft).IsJustActive());
            }
            else
            {
                HandInput(Handed.Right);
                if (Time.Totalf >= ignoreUntil) HandInput(Handed.Left);
            }
        }
        else Array.Clear(cursors);

        roads.Draw(session.Editor.Graph, session.Editing, session.Editor.Previous, session.Selected, showSurface);
    }

    private void HandInput(Handed side)
    {
        var hand = Input.Hand(side);
        int index = (int)side;
        var source = side == Handed.Left
            ? InteractorSource.HandLeft | InteractorSource.ControllerLeft
            : InteractorSource.HandRight | InteractorSource.ControllerRight;
        if (!hand.IsTracked || Interactor.IsInteracting(source))
        {
            cursors[index] = null;
            return;
        }

        Vector3? target = page == Page.Height || freehand ? (Vector3)hand.pinchPt
            : CarpetPlane.Target(hand.pinchPt, hand.aim.position, hand.aim.Forward, height);
        if (target is { } at && cursors[index] is { } last && Vector3.DistanceSquared(at, last) < .09f)
        {
            // Smooth small tracking jitter, including the movement as the pinch closes.
            target = Vector3.Lerp(last, at, 1 - MathF.Exp(-Time.Stepf * 26));
        }
        cursors[index] = target;
        Point(target, hand.IsJustPinched);
    }

    private void Point(Vector3? target, bool pinched)
    {
        if (target is not { } at) return;
        if (page == Page.Height)
        {
            Mesh.Cube.Draw(Material.Unlit, Matrix.TS(at, new Vec3(.17f, .002f, .17f)),
                Color.Hex(0x2adbb6ff).ToLinear());
            if (!pinched) return;
            height = at.Y;
            freehand = false;
            page = Page.Main;
            Notify("Höhe gesetzt");
        }
        else
        {
            var editor = session.Editor;
            var snapped = session.Mode == PlayMode.Building ? editor.Snap(at) : null;
            roads.Preview(at, snapped, editor.Previous, session.Settings);
            if (!pinched) return;
            var result = session.Pinch(at);
            Notify(result switch
            {
                Placement.Started => "Startpunkt gesetzt",
                Placement.Added => "Straße verlängert",
                Placement.Connected => "Straßen verbunden",
                Placement.SamePoint => "Etwas weiter weg zielen",
                Placement.AlreadyConnected => "Schon verbunden",
                _ => session.Selected == null ? "Auf die Straße zielen" : "Abschnitt ausgewählt"
            });
        }
        Sound.Click.Play(at, .32f);
        ignoreUntil = Time.Totalf + .12f;
    }

    private void Notify(string message)
    {
        feedback = message;
        feedbackUntil = Time.Totalf + 1.3f;
    }
}
