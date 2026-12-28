#include <stereokit.hlsli>

//--name = app/floor

struct psIn {
    float4 pos   : SV_POSITION;
    float4 world : TEXCOORD0;
};

psIn vs(float4 pos : SV_POSITION, sk_ids_t id) {
    psIn o;
    o.world = mul(pos, sk_inst[id.inst].world);
    o.pos = mul(o.world, sk_viewproj[id.view + sk_eye_offset]);
    return o;
}

// A quiet dotted play mat for desktop and headsets without passthrough.
// Dots every 10 cm give a sense of scale when placing the first waypoint.
float4 ps(float4 world : TEXCOORD0) : SV_TARGET {
    float2 p = world.xz;
    float2 cell = frac(p * 10 + 0.5) - 0.5;
    float aa = max(0.001, length(fwidth(p)) * 6);
    float mark = 1 - smoothstep(0.017 - aa, 0.017 + aa, length(cell));
    float fade = 1 - smoothstep(0.025, 0.15, aa);

    float3 mat = float3(0.47, 0.70, 0.56);
    float light = 1 - 0.14 * saturate(length(p - float2(0.3, -0.15)) * 0.77);
    return float4(mat * light + mark * fade * 0.21, 1);
}
