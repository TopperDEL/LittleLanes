# Little Lanes on Meta Quest 3

[Play in Quest Browser](https://topperdel.github.io/MagicCARpet/) · [Spielanleitung und Quest-Test](web/README.md) · [Spielideen](web/IDEEN.md)

Draw streets on the floor or a tabletop, add houses and trees, and watch toy cars drive around your room. Use the picture buttons to pick a model with a controller or a hand pinch. Open the gear to adjust the play surface, scale and real-world occlusion.

Little Lanes runs in a WebXR mixed reality session with passthrough. It saves one town in the browser and requests a persistent room anchor where supported. Open the same HTTPS address in the same Quest browser profile to continue playing.

## Development

Use Node.js 22 or newer.

```sh
cd web
npm ci
npm test
npm run build
```

The build produces a self-contained `web/dist/index.html`. Serve it over HTTPS for WebXR. GitHub Pages serves the root of the separate `gh-pages` branch. Keep `.nojekyll` and any custom domain's `CNAME` when publishing a new build.

Inspired by [City Carpet AR by Max van Leeuwen](https://maxvanleeuwen.com/project/city-carpet-in-augmented-reality/).
