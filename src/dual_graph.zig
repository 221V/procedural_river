
const std = @import("std");
const del = @import("delaunator.zig");

pub fn t_index(e: usize) usize { return e / 3; }
pub fn NEXT(e: usize) usize { return if (e % 3 == 2) e - 2 else e + 1; }
pub fn PREV(e: usize) usize { return if (e % 3 == 0) e + 2 else e - 1; }

pub const DualGraph = struct {
    allocator: std.mem.Allocator,
    s_coords: std.ArrayList(del.Point),
    edges: std.ArrayList(u32),
    opposites: std.ArrayList(i32),
    starts: []i32,
    t_coords: []del.Point,
    solid_edge_count: usize,
    ghost_vertex: usize,

    pub fn init(allocator: std.mem.Allocator, seeds: []const del.Point) !*DualGraph {
        const self = try allocator.create(DualGraph);
        self.allocator = allocator;
        self.s_coords = std.ArrayList(del.Point).init(allocator);
        try self.s_coords.appendSlice(seeds);

        const d = try del.Delaunator.init(allocator, seeds);
        defer d.deinit();

        self.edges = std.ArrayList(u32).init(allocator);
        self.opposites = std.ArrayList(i32).init(allocator);
        
        try self.addGhostStructure(d.triangles[0..d.triangles_len], d.halfedges[0..d.triangles_len]);
        
        self.starts = try allocator.alloc(i32, self.s_coords.items.len);
        @memset(self.starts, -1); // not 0 because 0 is valid value
        for (self.edges.items, 0..) |s, e| {
            if (self.starts[s] == -1) self.starts[s] = @intCast(e);
        }

        const num_t = self.edges.items.len / 3;
        self.t_coords = try allocator.alloc(del.Point, num_t);
        for (0..num_t) |t| {
            const e = 3 * t;
            const a = self.s_coords.items[self.edges.items[e]];
            const b = self.s_coords.items[self.edges.items[e+1]];
            const c = self.s_coords.items[self.edges.items[e+2]];
            if (self.is_ghost_triangle(t)) {
                const dx = b.x - a.x; const dy = b.y - a.y;
                self.t_coords[t] = .{ .x = a.x + 0.5*(dx+dy), .y = a.y + 0.5*(dy-dx) };
            } else {
                self.t_coords[t] = .{ .x = (a.x+b.x+c.x)/3.0, .y = (a.y+b.y+c.y)/3.0 };
            }
        }
        return self;
    }


    pub fn deinit(self: *DualGraph) void {
        self.s_coords.deinit();
        self.edges.deinit();
        self.opposites.deinit();
        self.allocator.free(self.starts);
        self.allocator.free(self.t_coords);
        self.allocator.destroy(self);
    }


    fn addGhostStructure(self: *DualGraph, triangles: []const u32, halfedges: []const i32) !void {
        const E = halfedges.len;
        self.solid_edge_count = E;
        self.ghost_vertex = self.s_coords.items.len;
        //try self.s_coords.append(.{ .x = 500, .y = 500 });
        //try self.s_coords.append(.{ .x = -2000, .y = -2000 });
        //try self.s_coords.append(.{ .x = -5000, .y = -5000 });
        try self.s_coords.append(.{ .x = -500, .y = -500 });

        var unpaired = std.AutoHashMap(u32, usize).init(self.allocator);
        defer unpaired.deinit();
        var unpaired_start: i32 = -1;
        var unpaired_count: usize = 0;

        for (halfedges, 0..) |h, e| {
            if (h == -1) {
                try unpaired.put(triangles[e], e);
                unpaired_start = @intCast(e);
                unpaired_count += 1;
            }
        }

        try self.edges.appendSlice(triangles);
        try self.opposites.appendSlice(halfedges);

        try self.edges.appendNTimes(0, 3 * unpaired_count);
        try self.opposites.appendNTimes(-1, 3 * unpaired_count);

        var curr_e = unpaired_start;
        for (0..unpaired_count) |i| {
            const e: usize = @intCast(curr_e);
            const ghost_e_base = E + 3 * i;
            
            self.opposites.items[e] = @intCast(ghost_e_base);
            self.opposites.items[ghost_e_base] = @intCast(e);
            self.edges.items[ghost_e_base] = triangles[NEXT(e)];

            self.edges.items[ghost_e_base + 1] = triangles[e];
            self.edges.items[ghost_e_base + 2] = @intCast(self.ghost_vertex);

            const next_i = (i + 1) % unpaired_count;
            const next_ghost_base = E + 3 * next_i;
            self.opposites.items[ghost_e_base + 2] = @intCast(next_ghost_base + 1);
            self.opposites.items[next_ghost_base + 1] = @intCast(ghost_e_base + 2);

            curr_e = @intCast(unpaired.get(triangles[NEXT(e)]).?);
        }
    }

    pub fn is_ghost_triangle(self: *const DualGraph, t: usize) bool { return (3 * t) >= self.solid_edge_count; }
    pub fn e_loop(self: *DualGraph, s: usize, out: *std.ArrayList(usize)) !void {
        const start_edge = self.starts[s];
        if (start_edge == -1) return;
        const e0: usize = @intCast(start_edge);
        var e = e0;
        const limit = self.edges.items.len;
        var count: usize = 0;
        while (count < limit) : (count += 1) {
            try out.append(e);
            const opp = self.opposites.items[e];
            if (opp == -1) break;
            e = NEXT(@intCast(opp));
            if (e == e0) break;
        }
    }
};

