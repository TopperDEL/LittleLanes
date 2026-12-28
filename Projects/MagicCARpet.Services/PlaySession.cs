using MagicCARpet.Contracts.Models;
using System.Numerics;

namespace MagicCARpet.Services;

public enum PlayMode { Ready, Building, Selecting, Driving }

public sealed class PlaySession
{
    public RoadEditor Editor { get; private set; } = new();
    public TrafficSimulation? Traffic { get; private set; }
    public PlayMode Mode { get; private set; }
    public bool Paused { get; set; }
    public Road? Selected { get; private set; }
    public RoadSettings Brush { get; private set; } = RoadSettings.Default;
    public RoadSettings Settings => Selected?.Settings ?? Brush;
    public bool Editing => Mode is PlayMode.Building or PlayMode.Selecting;

    public void Build()
    {
        Traffic = null;
        Selected = null;
        Mode = PlayMode.Building;
    }

    public void Drive()
    {
        Editor.EndStroke();
        Selected = null;
        Paused = false;
        if (Editor.Graph.Roads.Count == 0)
        {
            Mode = PlayMode.Ready;
            return;
        }
        Traffic = new TrafficSimulation(Editor.Graph);
        Mode = PlayMode.Driving;
    }

    public void StartDemo(Vector3 center, Vector3 forward)
    {
        Editor = DemoTown.Create(center, forward);
        Drive();
    }

    public void SelectRoad()
    {
        if (!Editing) return;
        Editor.EndStroke();
        Mode = PlayMode.Selecting;
    }

    public void SetSettings(RoadSettings settings)
    {
        settings.Validate();
        if (Mode == PlayMode.Building) Brush = settings;
        if (Selected != null) Editor.Configure(Selected, settings);
    }

    public Placement? Pinch(Vector3 point)
    {
        if (Mode == PlayMode.Selecting)
            Selected = Editor.PickRoad(point);
        return Mode == PlayMode.Building ? Editor.Place(point, Brush) : null;
    }

    public void Undo()
    {
        if (!Editing) return;
        Build();
        Editor.Undo();
    }
}
