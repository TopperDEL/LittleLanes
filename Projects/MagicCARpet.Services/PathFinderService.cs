using MagicCARpet.Contracts.Models;

namespace MagicCARpet.Services;

public sealed class PathFinderService
{
    public List<Node> FindShortestPath(Node start, Node target, IReadOnlyList<Node> nodes)
    {
        var allowed = nodes.ToHashSet();
        if (!allowed.Contains(start) || !allowed.Contains(target)) return [];
        return Reconstruct(start, target, Search(start, allowed));
    }

    internal List<Node> FindTrip(Node start, HashSet<Node> endpoints, Random random)
    {
        // A single directed search gives us both reachable destinations and their routes.
        var parents = Search(start);
        if (parents.Count == 0) return [];

        var destinations = parents.Keys.ToList();
        if (random.Next(4) != 0 && destinations.Any(endpoints.Contains))
            destinations.RemoveAll(n => !endpoints.Contains(n));

        return Reconstruct(start, destinations[random.Next(destinations.Count)], parents);
    }

    private static Dictionary<Node, Node> Search(Node start, HashSet<Node>? allowed = null)
    {
        var distances = new Dictionary<Node, float> { [start] = 0 };
        var parents = new Dictionary<Node, Node>();
        var pending = new PriorityQueue<Node, float>();
        pending.Enqueue(start, 0);

        while (pending.TryDequeue(out var current, out var distance))
        {
            if (distance > distances[current]) continue;
            foreach (var exit in current.Connections)
            {
                if (allowed != null && !allowed.Contains(exit.Target)) continue;

                var next = distance + exit.Length;
                if (distances.TryGetValue(exit.Target, out var best) && next >= best) continue;
                distances[exit.Target] = next;
                parents[exit.Target] = current;
                pending.Enqueue(exit.Target, next);
            }
        }

        return parents;
    }

    private static List<Node> Reconstruct(Node start, Node target, Dictionary<Node, Node> parents)
    {
        if (start != target && !parents.ContainsKey(target)) return [];
        var path = new List<Node> { target };
        while (target != start)
        {
            target = parents[target];
            path.Add(target);
        }

        path.Reverse();
        return path;
    }
}
