#nullable enable
using MagicCARpet.Contracts.Models;
using MagicCARpet.Services;
using StereoKit;

namespace MagicCARpet.Components;

internal sealed partial class CarpetGame
{
    private enum Page { Main, Options, Height, Clear }
    private Page page;
    private bool overPanel;

    private void Menu()
    {
        if (desktop && Input.Key(Key.Esc).IsJustActive()) SK.Quit();
        if (Input.Key(Key.Home).IsJustActive() || Input.ControllerMenuButton.IsJustActive())
            PositionPanel();

        if (page == Page.Main)
        {
            if (Input.Key(Key.Space).IsJustActive())
            {
                if (session.Editing) session.Drive();
                else session.Build();
            }
            if (Input.Key(Key.Backspace).IsJustActive()) session.Undo();
            if (session.Editing && Input.Key(Key.Return).IsJustActive())
            {
                session.Editor.EndStroke();
                session.Build();
            }
        }

        overPanel = Interactor.IsInteracting(InteractorSource.Mouse);
        UI.WindowBegin("MagicCARpet", ref panel, new Vec2(.286f, 0), UIWin.Normal,
            desktop ? UIMove.None : UIMove.FaceUser);
        switch (page)
        {
            case Page.Options:
                Options();
                break;
            case Page.Clear:
                UI.Label("Alle Straßen löschen?");
                if (Button("Löschen", half: true))
                {
                    session = new PlaySession();
                    page = Page.Main;
                }
                UI.SameLine();
                if (Button("Abbrechen")) page = Page.Options;
                break;
            case Page.Height:
                UI.Label("Direkt über der Fläche pinchen.");
                if (Button("Abbrechen")) page = Page.Options;
                break;
            default:
                MainMenu();
                break;
        }
        if (desktop && Input.Mouse.available)
        {
            var bottom = UI.LayoutLast.center.y - .03f;
            var bounds = new Bounds(new Vec3(0, (bottom + .04f) / 2, 0),
                                    new Vec3(.30f, .04f - bottom, .03f));
            overPanel |= bounds.Intersect(Hierarchy.ToLocal(Input.Mouse.Ray), out _);
        }
        UI.WindowEnd();
    }

    private void MainMenu()
    {
        var mode = session.Mode;
        if (session.Editing)
        {
            var hint = mode == PlayMode.Selecting
                ? session.Selected == null ? "Straßenabschnitt wählen" : "Spuren und Richtung wählen"
                : session.Editor.Previous == null
                    ? desktop ? "Ersten Punkt anklicken" : "Pinch für den ersten Punkt"
                    : desktop ? "Nächsten Punkt anklicken" : "Pinch für den nächsten Punkt";
            UI.Label(Time.Totalf < feedbackUntil ? feedback : hint, new Vec2(0, .029f), false, Align.Center);
            if (Button(session.Editor.Graph.Roads.Count == 0 ? "Baumodus verlassen" : "Autos starten", primary: true))
                session.Drive();

            if (mode == PlayMode.Building)
            {
                if (Button("Neue Straße", half: true)) session.Editor.EndStroke();
                UI.SameLine();
                if (Button("Rückgängig", enabled: session.Editor.CanUndo)) session.Undo();
            }
            if (mode == PlayMode.Building || session.Selected != null)
                RoadOptions();

            if (mode == PlayMode.Building)
            {
                if (Button("Spuren ändern", half: true, enabled: session.Editor.Graph.Roads.Count > 0))
                    session.SelectRoad();
            }
            else if (Button("Weiterbauen", half: true)) session.Build();
            UI.SameLine();
            if (Button("Optionen")) page = Page.Options;
        }
        else
        {
            if (Button("Straße bauen", primary: true)) session.Build();
            if (mode == PlayMode.Ready)
            {
                if (Button("Beispiel starten")) Demo();
            }
            else
            {
                if (Button(session.Paused ? "Weiter" : "Pause", half: true)) session.Paused = !session.Paused;
                UI.SameLine();
                if (Button(speed == 1 ? "Normal" : speed == 2 ? "Schnell" : "Langsam"))
                    speed = speed == 1 ? 2 : speed == 2 ? .5f : 1;
            }
            if (Button("Optionen")) page = Page.Options;
        }
    }

    private void RoadOptions()
    {
        var settings = session.Settings;
        string direction = settings.Direction switch
        {
            RoadDirection.Forward => "Einbahn vorwärts",
            RoadDirection.Reverse => "Einbahn rückwärts",
            _ => "Beide Richtungen"
        };
        if (Button(direction))
            session.SetSettings(settings with { Direction = (RoadDirection)(((int)settings.Direction + 1) % 3) });
        string lanes = settings.Lanes == 1 ? "1 Spur" : $"{settings.Lanes} Spuren";
        if (settings.Direction == RoadDirection.TwoWay) lanes += " je Richtung";
        if (Button(lanes))
            session.SetSettings(settings with { Lanes = settings.Lanes % 3 + 1 });
    }

    private void Options()
    {
        if (!desktop)
        {
            if (Button(freehand ? "Zeichnen im Raum" : "Zeichnen auf dem Teppich")) freehand = !freehand;
            if (Button("Höhe setzen", half: true)) page = Page.Height;
            UI.SameLine();
            if (Button("Boden"))
            {
                height = 0;
                freehand = false;
            }
        }
        if (Button(showSurface ? "Asphalt ausblenden" : "Asphalt einblenden")) showSurface = !showSurface;
        if (session.Editor.Graph.Nodes.Count > 0 && Button("Netz löschen …")) page = Page.Clear;
        if (Button("Spiel beenden")) SK.Quit();
        if (Button("Fertig", primary: true)) page = Page.Main;
    }

    private bool Button(string title, bool half = false, bool primary = false, bool enabled = true)
    {
        UI.PushEnabled(enabled);
        if (primary) UI.SetThemeColor(UIColor.Common, Color.Hex(0x08786dff));
        bool clicked = UI.Button(title, new Vec2(half ? .129f : 0, primary ? .042f : .035f), Align.Center);
        if (primary) UI.SetThemeColor(UIColor.Common, Color.Hex(0x2d4863ff));
        UI.PopEnabled();

        // Window mode has a mouse but no simulated hands.
        if (desktop && Input.Mouse.available)
        {
            var ray = Hierarchy.ToLocal(Input.Mouse.Ray);
            var bounds = UI.LayoutLast;
            bounds.dimensions.z = .012f;
            clicked = bounds.Intersect(ray, out _) && Input.Key(Key.MouseLeft).IsJustActive();
        }
        if (!clicked || !enabled) return false;
        feedbackUntil = 0;
        ignoreUntil = Time.Totalf + .23f;
        return true;
    }
}
