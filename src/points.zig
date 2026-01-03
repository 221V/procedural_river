
const std = @import("std");

const data = @import("points_data.zig");

const Point = @import("delaunator.zig").Point;

pub const PIXEL_SIZE: u32 = 1;
pub const CANVAS_SIZE: u32 = 1200;

pub fn getPointsFromPreset(allocator: std.mem.Allocator, preset_name: enum { hecto, kilo }) ![]Point {
    const raw_data = switch (preset_name) {
        .hecto => &data.HECTOPOINTS,
        .kilo => &data.KILOPOINTS,
    };

    var points = std.ArrayList(Point).init(allocator);

    for (raw_data) |p| {
        try points.append(.{ .x = p[0], .y = p[1] });
    }

    // N = Math.sqrt(points.length)
    const n_f = @sqrt(@as(f64, @floatFromInt(raw_data.len)));
    const N = @as(usize, @intFromFloat(n_f));
    
    for (0..N) |i| {
        const i_f = @as(f64, @floatFromInt(i));
        const w = 1000.0 * i_f / n_f;
        const stagger = 20.0 * @as(f64, @floatFromInt(i % 2));
        
        try points.append(.{ .x = -10.0 - stagger, .y = w });
        try points.append(.{ .x = 1010.0 + stagger, .y = w });
        try points.append(.{ .x = w, .y = -10.0 - stagger });
        try points.append(.{ .x = w, .y = 1010.0 + stagger });
    }

    return points.toOwnedSlice();
}

pub fn generateMiddlePoints(allocator: std.mem.Allocator, random: std.Random) ![]Point {
    var points = std.ArrayList(Point).init(allocator);
    const step_v: f64 = 25.0 * @as(f64, @floatFromInt(PIXEL_SIZE));
    const step_n: usize = CANVAS_SIZE / @as(u32, @intFromFloat(step_v));

    for (0..step_n) |i| {
        for (0..step_n) |j| {
            var x: f64 = 0;
            var y: f64 = 0;

            if (i == 0) {
                x = 0;
            } else if (i == step_n - 1) {
                x = @floatFromInt(CANVAS_SIZE - PIXEL_SIZE);
            } else {
                const base = @as(f64, @floatFromInt(i)) * step_v;
                const offset = @as(f64, @floatFromInt(random.intRangeAtMost(i32, -1, 1))) * @as(f64, @floatFromInt(PIXEL_SIZE));
                x = base + random.float(f64) * step_v + offset;
            }

            if (j == 0) {
                y = 0;
            } else if (j == step_n - 1) {
                y = @floatFromInt(CANVAS_SIZE - PIXEL_SIZE);
            } else {
                const base = @as(f64, @floatFromInt(j)) * step_v;
                const offset = @as(f64, @floatFromInt(random.intRangeAtMost(i32, -1, 1))) * @as(f64, @floatFromInt(PIXEL_SIZE));
                y = base + random.float(f64) * step_v + offset;
            }

            x = @floor(x / @as(f64, @floatFromInt(PIXEL_SIZE))) * @as(f64, @floatFromInt(PIXEL_SIZE));
            y = @floor(y / @as(f64, @floatFromInt(PIXEL_SIZE))) * @as(f64, @floatFromInt(PIXEL_SIZE));
            try points.append(.{ .x = x, .y = y });
        }
    }

    const N: usize = 12; // sqrt 144
    const size_f = @as(f64, @floatFromInt(CANVAS_SIZE));
    for (0..N) |idx| {
        const i_f: f64 = @floatFromInt(idx);
        const w = size_f * i_f / @as(f64, @floatFromInt(N));
        const stagger = 20.0 * @as(f64, @floatFromInt(idx % 2));
        try points.append(.{ .x = -50.0 - stagger, .y = w });
        try points.append(.{ .x = size_f + 50.0 + stagger, .y = w });
        try points.append(.{ .x = w, .y = -50.0 - stagger });
        try points.append(.{ .x = w, .y = size_f + 50.0 + stagger });
    }

    return points.toOwnedSlice();
}

