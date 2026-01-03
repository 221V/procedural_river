
const std = @import("std");

const zigimg = @import("zigimg.zig");
const simplex = @import("simplex.zig");
const dg_mod = @import("dual_graph.zig");
const points_gen = @import("points.zig");

const Color = zigimg.color.Rgba32;
const CANVAS_SIZE = points_gen.CANVAS_SIZE;
const PIXEL_SIZE = points_gen.PIXEL_SIZE;

pub fn main() !void {
    var gpa = std.heap.GeneralPurposeAllocator(.{}){};
    const allocator = gpa.allocator();
    const now = std.time.timestamp();
    var prng = std.Random.DefaultPrng.init(@intCast(now));
    const random = prng.random();

    //const seeds = try points_gen.generateMiddlePoints(allocator, random);
    const seeds = try points_gen.getPointsFromPreset(allocator, .kilo);
    defer allocator.free(seeds);
    
    const G = try dg_mod.DualGraph.init(allocator, seeds);
    defer G.deinit();

    const noise = simplex.SimplexNoise.init(random);
    const num_t = G.edges.items.len / 3;
    var t_elevation = try allocator.alloc(f64, num_t);
    defer allocator.free(t_elevation);

    for (0..num_t) |t| {
        const p = G.t_coords[t];
        t_elevation[t] = noise.noise2D(p.x / 1000.0, p.y / 1000.0);
    }

    var t_outflow = try allocator.alloc(i32, num_t);
    var t_order = std.ArrayList(usize).init(allocator);
    @memset(t_outflow, -1);
    defer allocator.free(t_outflow);
    defer t_order.deinit();

    var seed_edges = std.ArrayList(usize).init(allocator);
    defer seed_edges.deinit();
    try G.e_loop(G.ghost_vertex, &seed_edges);
    
    for (seed_edges.items) |e| {
        const t = dg_mod.t_index(e);
        if (t_outflow[t] == -1) {
            t_outflow[t] = @intCast(t);
            try t_order.append(t);
        }
    }

    var head: usize = 0;
    while (head < t_order.items.len) : (head += 1) {
        // Biased picking (аналог JS logic)
        const remaining = t_order.items.len - head;
        if (remaining > 4) {
            for (0..2) |_| { // try twice got better
                const pivot = head + random.uintLessThan(usize, remaining);
                if (t_elevation[t_order.items[pivot]] < t_elevation[t_order.items[head]]) {
                    std.mem.swap(usize, &t_order.items[pivot], &t_order.items[head]);
                }
            }
        }

        const t_curr = t_order.items[head];
        for (0..3) |j| {
            const opp = G.opposites.items[3 * t_curr + j];
            if (opp == -1) continue;
            const t_nb = dg_mod.t_index(@intCast(opp));
            if (t_outflow[t_nb] == -1) {
                t_outflow[t_nb] = @intCast(t_curr);
                try t_order.append(t_nb);
            }
        }
    }


    var t_strahler = try allocator.alloc(i8, num_t);
    @memset(t_strahler, 0);
    defer allocator.free(t_strahler);
    var idx: usize = t_order.items.len;
    while (idx > 0) {
        idx -= 1;
        const t1 = t_order.items[idx];
        const ds = t_outflow[t1];
        if (ds < 0 or @as(usize, @intCast(ds)) == t1) continue;
        const t2 = @as(usize, @intCast(ds));
        if (t_strahler[t1] == 0) t_strahler[t1] = 1;
        if (t_strahler[t1] == t_strahler[t2]) {
            t_strahler[t2] += 1;
        } else if (t_strahler[t1] > t_strahler[t2]) {
            t_strahler[t2] = t_strahler[t1];
        }
    }

    var image = try zigimg.Image.create(allocator, CANVAS_SIZE, CANVAS_SIZE, .rgba32);
    @memset(image.pixels.rgba32, Color.initRgba(230, 230, 230, 255));
    defer image.deinit();

    const river_blue = Color.initRgba(53, 86, 222, 255);
    const scale = @as(f64, @floatFromInt(CANVAS_SIZE)) / 1000.0;
    
    for (0..num_t) |t| {
        const ds = t_outflow[t];
        if (ds >= 0 and @as(usize, @intCast(ds)) != t and !G.is_ghost_triangle(t)) {
            const p1 = G.t_coords[t];
            const p2 = G.t_coords[@intCast(ds)];
            const thick = @as(u32, @intCast(t_strahler[t]));
            if (thick == 0) continue;

            const x1: i32 = @intFromFloat(p1.x * scale);
            const y1: i32 = @intFromFloat(p1.y * scale);
            const x2: i32 = @intFromFloat(p2.x * scale);
            const y2: i32 = @intFromFloat(p2.y * scale);
            
            try drawRiverStep(&image, x1, y1, x2, y2, river_blue, thick * 2);
        }
    }

    var buf: [64]u8 = undefined;
    const filename = try std.fmt.bufPrint(&buf, "map_{d}.png", .{now});
    try image.writeToFilePath(filename, .{ .png = .{} });
    //try image.writeToFilePath("map.png", .{ .png = .{} });
    std.debug.print("{s} saved!\n", .{filename});
}


fn drawRiverStep(img: *zigimg.Image, x1: i32, y1: i32, x2: i32, y2: i32, color: Color, thickness: u32) !void {
    const ps = @as(i32, @intCast(points_gen.PIXEL_SIZE));
    const mid_x = @divTrunc(@divTrunc(x1 + x2, 2), ps) * ps;
    const mid_y = @divTrunc(@divTrunc(y1 + y2, 2), ps) * ps;
    if (@abs(x1 - x2) > @abs(y1 - y2)) {
        drawHLine(img, x1, mid_x, y1, color, thickness);
        drawVLine(img, mid_x, y1, y2, color, thickness);
        drawHLine(img, mid_x, x2, y2, color, thickness);
    } else {
        drawVLine(img, x1, y1, mid_y, color, thickness);
        drawHLine(img, x1, x2, mid_y, color, thickness);
        drawVLine(img, x2, mid_y, y2, color, thickness);
    }
}

fn drawHLine(img: *zigimg.Image, x1: i32, x2: i32, y: i32, color: Color, thickness: u32) void {
    if (y < 0 or y >= @as(i32, @intCast(img.height))) return;
    const s = @max(0, @min(x1, x2));
    const e = @min(@as(i32, @intCast(img.width)) - 1, @max(x1, x2));
    if (s <= e) drawRect(img, @intCast(s), @intCast(y), @intCast(e - s + 1), thickness, color);
}

fn drawVLine(img: *zigimg.Image, x: i32, y1: i32, y2: i32, color: Color, thickness: u32) void {
    if (x < 0 or x >= @as(i32, @intCast(img.width))) return;
    const s = @max(0, @min(y1, y2));
    const e = @min(@as(i32, @intCast(img.height)) - 1, @max(y1, y2));
    if (s <= e) drawRect(img, @intCast(x), @intCast(s), thickness, @intCast(e - s + 1), color);
}

fn drawRect(img: *zigimg.Image, x: u32, y: u32, w: u32, h: u32, color: Color) void {
    for (0..h) |dy| {
        for (0..w) |dx| {
            const py = y + dy; const px = x + dx;
            if (px < img.width and py < img.height) img.pixels.rgba32[py * img.width + px] = color;
        }
    }
}

