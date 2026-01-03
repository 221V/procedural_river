// From http://www.redblobgames.com/1722-b-rep-triangle-meshes/
// Copyright 2017 Red Blob Games <redblobgames@gmail.com>
// License: Apache v2.0 <http://www.apache.org/licenses/LICENSE-2.0.html>

/* Indexing functions for triangle edges in a flat array */
function t_index(e) { return (e/3) | 0; }
function PREV(e) { return (e % 3 == 0) ? e+2 : e-1; }
function NEXT(e) { return (e % 3 == 2) ? e-2 : e+1; }


class DualGraph {
    constructor(seeds) {
        this.s_coords = seeds;

        let delaunator = new Delaunator(seeds);
        this.edges = delaunator.triangles;
        this.opposites = delaunator.halfedges;

        // Ghost structure fills in the nulls with sentinel values
        this.addGhostStructure(delaunator.triangles, delaunator.halfedges);
        
        // Construct an index for finding all edges connected to a seed
        this.starts = new Int32Array(seeds.length);
        for (let e = 0; e < this.edges.length; e++) {
            this.starts[this.edges[e]] = this.starts[this.edges[e]] || e;
        }

        // Construct triangle coordinates
        this.t_coords = new Array(this.edges.length / 3);
        for (let e = 0; e < this.edges.length; e += 3) {
            let a = seeds[this.edges[e]],
                b = seeds[this.edges[e+1]],
                c = seeds[this.edges[e+2]];
            if (this.is_ghost_edge(e)) {
                // ghost triangle center is just outside the unpaired edge
                let dx = b[0]-a[0], dy = b[1]-a[1];
                this.t_coords[e/3] = [a[0] + 0.5*(dx+dy), a[1] + 0.5*(dy-dx)];
            } else {
                // solid triangle center is at the centroid
                this.t_coords[e/3] = [(a[0] + b[0] + c[0])/3,
                                      (a[1] + b[1] + c[1])/3];
            }
        }
    }

    
    /* Pair up the unpaired edges */
    addGhostStructure(triangles, halfedges) {
        let E = halfedges.length;
        this._solidEdgeCount = E;
        this.ghostVertex = this.s_coords.length;
        this.s_coords[this.ghostVertex] = [500, 500];
        
        let unpairedEdgeCount = 0, unpairedStart = -1;
        let unpaired = []; // seed to edge
        for (let e = 0; e < E; e++) {
            if (halfedges[e] === -1) {
                unpairedEdgeCount++;
                unpaired[triangles[e]] = e;
                unpairedStart = e;
            }
        }

        let edges = new Int32Array(E + 3*unpairedEdgeCount);
        edges.set(triangles);
        let opposites = new Int32Array(E + 3*unpairedEdgeCount);
        opposites.set(halfedges);

        for (let i = 0, e = unpairedStart; i < unpairedEdgeCount; i++, e = unpaired[edges[NEXT(e)]]) {
            // Construct a ghost edge for e
            let ghostEdge = E + 3*i;
            opposites[e] = ghostEdge;
            opposites[ghostEdge] = e;
            edges[ghostEdge] = edges[NEXT(e)];
            
            // Construct the rest of the ghost triangle
            edges[ghostEdge+1] = edges[e];
            edges[ghostEdge+2] = this.ghostVertex;
            let k = E + (3*i + 4) % (3*unpairedEdgeCount);
            opposites[ghostEdge+2] = k;
            opposites[k] = ghostEdge+2;
        }

        this.edges = edges;
        this.opposites = opposites;
    }
    

    s_begin(e) { return this.edges[e]; }
    s_end(e) { return this.edges[NEXT(e)]; }
    e_triangle(t) { return [3*t, 3*t+1, 3*t+2]; }
    s_triangle(t) { return this.e_triangle(t).map((e) => this.edges[e]); }
    t_neighbors(t) { return this.e_triangle(t).map((e) => t_index(this.opposites[e])); }
    s_neighbors(s) { return this.e_loop(s).map((e) => this.s_end(e)); }
    t_polygon(s) { return this.e_loop(s).map((e) => t_index(e)); }
    e_loop(s) {
        const e0 = this.starts[s];
        let e = e0;
        let output = [];
        do {
            output.push(e);
            e = NEXT(this.opposites[e]);
        } while (e != e0);
        return output;
    }

    is_ghost_seed(s) { return s == this.ghostVertex; }
    is_ghost_edge(e) { return e >= this._solidEdgeCount; }
    is_ghost_edge_boundary(e) { return this.is_ghost_edge(e) && (e % 3 == 0); }
    is_ghost_triangle(t) { return this.is_ghost_edge(3*t); }
}
