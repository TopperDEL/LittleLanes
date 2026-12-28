using System.Numerics;
using MagicCARpet.Services;
using StereoKit;

namespace MagicCARpet.Components;

internal sealed class CarRenderer
{
    private static readonly Color[] Paint =
    [
        Color.Hex(0xff463dff).ToLinear(), Color.Hex(0x24d4bcff).ToLinear(),
        Color.Hex(0xffbd20ff).ToLinear(), Color.Hex(0x4ea4ffff).ToLinear(),
        Color.Hex(0xff736bff).ToLinear(), Color.Hex(0xb78dffff).ToLinear(),
        Color.Hex(0x91dd52ff).ToLinear()
    ];

    private static readonly Color Glass = Color.Hex(0x234466ff).ToLinear();
    private static readonly Color Rubber = Color.Hex(0x162134ff).ToLinear();
    private static readonly Color Ivory = Color.Hex(0xfff5dfff).ToLinear();
    private static readonly Color Chrome = Color.Hex(0xc9dce6ff).ToLinear();
    private static readonly Color Tail = Color.Hex(0x99142aff).ToLinear();
    private static readonly Color Brake = Color.Hex(0xff3212ff).ToLinear();
    private readonly Mesh box = Mesh.GenerateRoundedCube(Vec3.One, .14f, 2);
    private readonly Mesh wheel = Mesh.GenerateCylinder(1, 1, Vec3.Right, 16);
    private readonly Mesh oval = Mesh.GenerateCircle(1, 24);
    private readonly Material shadow = Material.Unlit.Copy();

    public CarRenderer()
    {
        shadow.Transparency = Transparency.Blend;
        shadow.DepthWrite = false;
    }

    public void Draw(Car car)
    {
        // Local model coordinates are millimetres. Wheels rest at Y=0, nose points down -Z.
        var up = Vector3.Cross(car.Forward, Vector3.UnitY).LengthSquared() < 1e-8f
            ? Vector3.Cross(Vector3.UnitX, car.Forward) : Vector3.UnitY;
        var pose = Matrix.TRS(car.Position, Quat.LookAt(Vec3.Zero, car.Forward, up), .001f);
        var paint = Paint[car.Id % Paint.Length];
        oval.Draw(shadow, Matrix.TS(0, 1, 0, new Vec3(34, 1, 61)) * pose, new Color(0, 0, 0, .32f));
        Part(pose, Rubber, 0, 5, 0, 22, 4, 49);
        Part(pose, paint, 0, 10, 0, 26, 12, 54);

        switch (car.Id % 3)
        {
            case 0: // Coupe with a racing stripe
                Part(pose, Glass, 0, 18, 2, 22, 10, 30);
                Part(pose, paint, 0, 19, 5, 22.5f, 6, 1.6f);
                Part(pose, paint, 0, 23, 3, 21, 2.5f, 21);
                Part(pose, Ivory, 0, 24.3f, 3, 4, .5f, 20);
                Part(pose, Ivory, 0, 16, -19, 4, .5f, 11);
                break;
            case 1: // Two-tone camper van
                Part(pose, Glass, 0, 20, 0, 25, 12, 51);
                Part(pose, Ivory, 0, 26, 0, 26, 4, 52);
                Part(pose, Ivory, 0, 16, 0, 26, 3, 53);
                Part(pose, Ivory, 0, 21, -9, 25.5f, 8, 2);
                Part(pose, Ivory, 0, 21, 10, 25.5f, 8, 2);
                Part(pose, Chrome, 0, 28.5f, -7, 23, 1.5f, 2);
                Part(pose, Chrome, 0, 28.5f, 11, 23, 1.5f, 2);
                Part(pose, paint, 0, 30, 2, 10, 2, 36);
                break;
            default: // Pickup with a recessed bed
                Part(pose, Glass, 0, 19, -6, 23, 11, 23);
                Part(pose, paint, 0, 20, 2, 23.5f, 9, 2);
                Part(pose, paint, 0, 24.5f, -5, 24, 3, 19);
                Part(pose, Rubber, 0, 16, 15, 21, 1, 17);
                Part(pose, paint, -11.5f, 17, 15, 3, 4, 21);
                Part(pose, paint, 11.5f, 17, 15, 3, 4, 21);
                Part(pose, paint, 0, 17, 25, 24, 4, 3);
                break;
        }

        for (int side = -1; side <= 1; side += 2)
        {
            for (int axle = -1; axle <= 1; axle += 2)
            {
                wheel.Draw(Material.Default, Matrix.TS(side * 12, 5.5f, axle * 16, new Vec3(4, 11, 11)) * pose, Rubber);
                wheel.Draw(Material.Default, Matrix.TS(side * 14, 5.5f, axle * 16, new Vec3(.8f, 6, 6)) * pose, Chrome);
            }

            Part(pose, Chrome, side * 13, 12, 2, 1, 1, 4);
            box.Draw(Material.Unlit, Matrix.TS(side * 8, 11, -26.5f, new Vec3(6, 4, 2)) * pose, Ivory);
            box.Draw(Material.Unlit, Matrix.TS(side * 8, 11, 26.5f, new Vec3(6, 4, 2)) * pose, car.Braking ? Brake : Tail);
        }
        Part(pose, Rubber, 0, 9, -26.5f, 8, 4, 2);
        Part(pose, Chrome, 0, 6, -26.5f, 21, 1.5f, 2);
        Part(pose, Chrome, 0, 6, 26.5f, 21, 1.5f, 2);
    }

    private void Part(Matrix pose, Color color, float x, float y, float z, float w, float h, float l) =>
        box.Draw(Material.Default, Matrix.TS(x, y, z, new Vec3(w, h, l)) * pose, color);
}
