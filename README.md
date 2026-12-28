# Little Lanes on Meta Quest 3

[Launch in Quest Browser](https://topperdel.github.io/MagicCARpet/) · [Spielanleitung und Build](web/README.md)

The WebXR prototype in `web/` places toy streets, buildings, trees and moving cars directly in your room. It requires mixed reality with passthrough. It saves one local layout and requests a persistent room anchor where supported.

# MagicCARpet

Draw a miniature road network in mixed reality, then watch a fleet of toy cars find its way through it. The prototype uses C#, StereoKit and OpenXR. It was inspired by [City Carpet AR by Max van Leeuwen](https://maxvanleeuwen.com/project/city-carpet-in-augmented-reality/).

[Deutsche Spielanleitung und Quest-Test](SPIELEN.md)

## Play

Choose **Beispiel starten** for a working intersection or **Straße bauen** to start with a blank surface. On a headset, touch the menu buttons with your index finger. Aim at the floor and pinch once per waypoint. Close to the surface, trace the road directly with your hand. **Optionen** lets you set the surface height, draw freely in 3D or hide the asphalt so only cars remain on the physical rug during play.

- **Neue Straße** ends a stroke. Start or finish another one on a highlighted waypoint to form a junction. Crossing lines alone do not connect.
- The direction and lane buttons cycle through both directions, one-way along the stroke or against it, and one to three lanes per direction. **Spuren ändern** lets you pinch an existing section and edit it. **Weiterbauen** returns to the drawing tool.
- **Autos starten** starts a fresh simulation. **Pause** freezes it. The speed button cycles through normal, fast and slow. Going back into construction removes the cars and retains the network.
- On desktop, click to place points. Space switches between building and driving, Return starts another street, Backspace undoes the last edit and Escape quits.

The network is kept in memory for the current session. Placement is relative to the tracking origin. There is no automatic rug recognition or saved spatial anchor. Traffic lights, emergency vehicles, scenery and downloadable vehicle packs are future work.

## Run and build

Use the .NET 11 SDK. Both app projects reference StereoKit 0.4.0-preview.4127. The logic and test projects have no dependency on the renderer.

```sh
dotnet test Projects/MagicCARpet.Tests
dotnet run --project MagicCARpet.csproj -- --desktop
dotnet run --project MagicCARpet.csproj -- --desktop --demo
```

On Apple Silicon, the desktop view opens by default. To create a locally signed, framework-dependent app bundle, run `Platforms/Net/package-macos.sh`. The app appears in `bin/macOS/MagicCARpet.app` and uses the installed .NET 11 runtime. Other desktop systems can omit `--desktop` to request OpenXR.

For Quest, use the .NET Android workload, Android SDK 37 and JDK 21. The Android project builds an ARM64 APK with the standard OpenXR loader and embedded assemblies. The debug package is for local device testing.

```sh
dotnet build Projects/Android/MagicCARpet.Android.csproj -c Debug
adb install -r Projects/Android/bin/Debug/net11.0-android/android-arm64/com.companyname.magiccarpet-Signed.apk
```

The existing Android application ID is unchanged. Android requires the signing key to match for an in-place update.

## How it works

- `Graph` stores a single road per pair of endpoints and derives the outgoing connections from its direction. Lane centres and painted lane guides use the same offsets. Units are metres and each lane is 45 mm wide.
- `RoadEditor` snaps to the closest node within 6 cm. It maintains undo history for added segments and changes of direction or lane count. `CarpetPlane` projects a hand or mouse ray onto a horizontal surface.
- `PlaySession` handles transitions between building, selecting and driving. `PathFinderService` uses Dijkstra's algorithm. A route starts on a node with an exit, favours natural entrances and ends at a randomly selected reachable destination.
- `TrafficSimulation` advances at 60 ticks per second. It limits the fleet to 12 cars, samples curved paths through junctions and reserves space ahead to avoid other cars. A vehicle blocked for over six seconds is recycled. This is a toy simulation, and tightly overlapping roads may cause queues or unexpected turns.
- `RoadRenderer` batches the surface and paint into a mesh rebuilt on edits. `CarRenderer` draws three vehicle shapes from shared primitives. Future model packs can replace these shapes independently of routing. The vehicle origin is at road level, the nose points along local −Z and the nominal footprint is 55 × 28 mm.
- `Helper/PassthroughStepper.cs` requests the OpenXR passthrough extension before StereoKit starts. When passthrough is unavailable on an opaque display, the app draws a dotted virtual mat.
