#!/bin/sh
# Local Apple Silicon build. The host supplies the .NET 11 runtime.
set -eu
cd "$(dirname "$0")/../.."
publish=bin/macOS/publish
bundle=bin/macOS/MagicCARpet.app
dotnet publish MagicCARpet.csproj -c Release -r osx-arm64 --self-contained false -o "$publish" "$@"

app="$bundle/Contents/MacOS"
native="$app/runtimes/osx-arm64/native"
mkdir -p "$native"
cp "$publish/MagicCARpet" "$publish"/*.dll "$publish"/*.json "$app/"
cp -R "$publish/Assets" "$app/"
# StereoKit preloads MoltenVK from the runtime-specific native folder.
cp "$publish"/*.dylib "$native/"
cp Platforms/Net/Info.plist "$bundle/Contents/Info.plist"
codesign --force --deep --sign - "$bundle"
codesign --verify --deep --strict "$bundle"
echo "Built $bundle"
