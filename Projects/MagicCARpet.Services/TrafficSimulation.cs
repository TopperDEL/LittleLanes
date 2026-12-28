using MagicCARpet.Contracts.Models;
using System.Numerics;

namespace MagicCARpet.Services;

/// <summary>Traffic on a fixed road network. Create a new simulation after editing the graph.</summary>
public sealed class TrafficSimulation
{
    private readonly List<Car> _cars = [];
    private readonly PathFinderService _routes = new();
    private readonly Random _random;
    private readonly Node[] _starts;
    private readonly Node[] _entrances;
    private readonly HashSet<Node> _endpoints;
    private readonly int _capacity;
    private int _nextId;
    private float _untilSpawn;
    private double _elapsed;

    public IReadOnlyList<Car> Cars => _cars;
    public int CompletedTrips { get; private set; }

    public TrafficSimulation(Graph graph, int? seed = null)
    {
        _random = seed.HasValue ? new Random(seed.Value) : new Random();
        var degree = graph.Nodes.ToDictionary(n => n, _ => 0);
        float laneMetres = 0;
        foreach (var road in graph.Roads)
        {
            degree[road.Start]++;
            degree[road.End]++;
            laneMetres += road.Length * road.Settings.TotalLanes;
        }

        _capacity = Math.Clamp((int)Math.Ceiling(laneMetres / 0.75f), 2, 12);
        _starts = graph.Nodes.Where(n => n.Connections.Count > 0).ToArray();
        var arrivals = _starts.SelectMany(n => n.Connections).Select(e => e.Target).ToHashSet();
        _entrances = _starts.Where(n => degree[n] == 1 || !arrivals.Contains(n)).ToArray();
        _endpoints = graph.Nodes.Where(n => degree[n] == 1 || n.Connections.Count == 0).ToHashSet();
        TrySpawn();
    }

    public void Step(float seconds)
    {
        if (seconds <= 0 || !float.IsFinite(seconds) || _starts.Length == 0) return;

        // A tracking interruption must not fling the cars across the carpet on resume.
        const double tick = 1.0 / 60;
        _elapsed += Math.Min(seconds, 0.25f);
        while (_elapsed >= tick)
        {
            _elapsed -= tick;
            Update((float)tick);
        }
    }

    private void Update(float dt)
    {
        // Oldest first gives a waiting car priority over newly spawned traffic.
        foreach (var car in _cars) car.Release();
        for (int i = 0; i < _cars.Count; i++)
        {
            var car = _cars[i];
            car.Advance(dt, _cars);
            if (car.Arrived) CompletedTrips++;
            // Even two nearly coincident user-drawn roads must not freeze the fleet.
            // Recycle a permanently blocked car instead of driving it through another.
            if (car.Arrived || car.WaitSeconds > 6) _cars.RemoveAt(i--);
        }

        _untilSpawn -= dt;
        if (_cars.Count == 0 || (_untilSpawn <= 0 && _cars.Count < _capacity)) TrySpawn();
    }

    private void TrySpawn()
    {
        if (_starts.Length == 0) return;
        // Prefer natural entrances; a loop or a disconnected component is also playable.
        for (int attempt = 0; attempt < 4; attempt++)
        {
            var choices = _entrances.Length > 0 && _random.Next(4) != 0 ? _entrances : _starts;
            var start = choices[_random.Next(choices.Length)];
            var trip = _routes.FindTrip(start, _endpoints, _random);
            if (trip.Count < 2) continue;
            var path = new DrivingPath(trip, _random.NextDouble());
            var car = new Car(_nextId, path, 0.13f + _random.NextSingle() * 0.08f);
            if (!car.CanEnter(_cars)) continue;

            _cars.Add(car);
            _nextId++;
            _untilSpawn = 0.65f + _random.NextSingle() * 0.65f;
            return;
        }
        _untilSpawn = 0.25f;
    }
}

public sealed class Car
{
    private readonly DrivingPath _path;
    private readonly float _cruiseSpeed;
    private readonly CarPose[] _preview = new CarPose[8];
    private int _reserved;
    private float _distance;
    private float _speed;
    private CarPose _pose;

    public int Id { get; }
    public Vector3 Position => _pose.Position;
    public Vector3 Forward => _pose.Forward;
    public bool Braking => WaitSeconds > 0;
    internal float WaitSeconds { get; private set; }
    internal bool Arrived => _distance >= _path.Length;

    internal Car(int id, DrivingPath path, float speed)
    {
        Id = id;
        _path = path;
        _cruiseSpeed = speed;
        _pose = path.At(0);
    }

    internal bool CanEnter(List<Car> cars) => TryReserve(0, cars);
    internal void Release() => _reserved = 0;

    internal void Advance(float dt, List<Car> cars)
    {
        _speed = Math.Min(_cruiseSpeed, _speed + dt * 0.45f);
        var next = _distance + _speed * dt;
        if (!TryReserve(next, cars))
        {
            _speed = 0;
            WaitSeconds += dt;
            return;
        }
        _distance = next;
        _pose = _preview[0];
        WaitSeconds = 0;
    }

    // Reserve the upcoming 84 mm as a unit, including bends. Cars yield to both
    // occupied space and paths already granted this tick, even at unconnected crossings.
    private bool TryReserve(float next, List<Car> cars)
    {
        int count = 0;
        for (int i = 0; i < _preview.Length; i++)
        {
            float at = next + i * 0.012f;
            _preview[count++] = _path.At(at);
            if (at >= _path.Length) break;
        }

        foreach (var other in cars)
        {
            if (other == this) continue;
            if (Vector3.DistanceSquared(_preview[0].Position, other.Position) > 0.24f * 0.24f)
                continue;
            for (int i = 0; i < count; i++)
            {
                if (other._reserved == 0 && _preview[i].Overlaps(other._pose)) return false;
                for (int j = 0; j < other._reserved; j++)
                    if (_preview[i].Overlaps(other._preview[j])) return false;
            }
        }
        _reserved = count;
        return true;
    }
}
