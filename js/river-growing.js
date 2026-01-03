
const LARGE = false; // for capturing high density images (slow)

let CANVASSIZE = 600;
let points = KILOPOINTS;
let INITIAL_TRIANGLES_PER_FRAME = 200;

if (LARGE) {
    CANVASSIZE = 2000;
    points = DECAKILOPOINTS;
    INITIAL_TRIANGLES_PER_FRAME = 1000000;
}

let G = new DualGraph(points.concat(makeExtraBoundaryPoints(Math.sqrt(points.length))));


/* Consistent random numbers */
let _NOISE = new SimplexNoise();
function consistent_random(x, y) {
    return _NOISE.noise2D(x+0.5, y+0.5)/2 + 0.5;
}


/* Return value clamped to the closed interval [lo, hi] */
function clamp(value, lo, hi) {
    if (value < lo) { value = lo; }
    if (value > hi) { value = hi; }
    return value;
}


/* Distance from line segment p1--p2 intersection with p3--p4, 
   <=0.0 if its within the line segment, >0.0 if it's outside */
function segment_segment_intersection(x1, y1, x2, y2, x3, y3, x4, y4) {
    // from http://paulbourke.net/geometry/pointlineplane/
    let ua = ((x4-x3)*(y1-y3) - (y4-y3)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));
    let ub = ((x2-x1)*(y1-y3) - (y2-y1)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));
    return [Math.abs(0.5 - ua) - 0.5, Math.abs(0.5 - ub) - 0.5];
}


/* The initial point set I have creates skinny triangles at the boundary;
   this is a workaround for now */
function makeExtraBoundaryPoints(N) {
    let points = [];
    for (let i = 0; i < N; i++) {
        let w = 1000 * i / N;
        let stagger = 20 * (i % 2);
        points.push([-10-stagger, w], [1010+stagger, w],
                    [w, -10-stagger], [w, 1010+stagger]);
    }
    return points;
}


/* For an array A choose an element lo <= pivot < hi
   (half open interval) and swap A[lo], A[pivot]. Pass
   in 0.0 <= random_number < 1.0 */
function swap_with_random_pivot(A, lo, hi, random_number) {
    let pivot = lo + Math.floor(random_number * (hi - lo));
    let swap = A[lo];
    A[lo] = A[pivot];
    A[pivot] = swap;
}


class Diagram {
    constructor (canvasId, G) {
        this.animation = null;
        this.triangles_per_frame = INITIAL_TRIANGLES_PER_FRAME;
        this.G = G;
        this.t_range = [0, G.edges.length/3];
        this.canvas = document.getElementById(canvasId);
        this.canvas.width = CANVASSIZE;
        this.canvas.height = CANVASSIZE;
        this.ctx = this.canvas.getContext('2d');
        this.ctx.scale(this.canvas.width / 1000, this.canvas.height / 1000);
        this.clear();
    }

    clear() {
        this.ctx.fillStyle = "hsl(0,0%,90%)";
        this.ctx.fillRect(0, 0, 1000, 1000);
    }

    animate(callback) {
        // call the callback with t_range set to different ranges,
        // and stop when the triangles run out
        if (this.animation !== null) { clearInterval(this.animation); }
        this.triangles_per_frame = Math.ceil(this.triangles_per_frame * 1.3); // each time run faster so reader doesn't get bored
        this.t_range = [0, Math.min(this.G.edges.length/3, this.triangles_per_frame)];
        this.clear();
        callback();
        this.animation = setInterval(() => {
            this.t_range = [this.t_range[1],
                            Math.min(this.G.edges.length/3,
                                     this.t_range[1] + this.triangles_per_frame)];
            callback();
            if (this.t_range[1] - this.t_range[0] === 0) {
                clearInterval(this.animation);
                this.animation = null;
            }
        }, 30);
    }
    
    drawBlackEdges({t_order}, color="hsl(0,0%,50%)", lineWidth=300/CANVASSIZE, e_filter=null) {
        let {G, ctx, t_range} = this;
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        for (let i = t_range[0]; i < t_range[1]; i++) {
            let t = t_order[i];
            for (let e = 3*t; e < 3*t + 3; e++) {
                if (G.is_ghost_edge(e)) { continue; }
                if (e_filter !== null && !e_filter[e]) { continue; }
                let s1 = G.s_begin(e), s2 = G.s_end(e);
                let p1 = G.s_coords[s1], p2 = G.s_coords[s2];
                ctx.beginPath();
                ctx.moveTo(p1[0], p1[1]);
                ctx.lineTo(p2[0], p2[1]);
                ctx.stroke();
            }
        }
        return this;
    }

    drawRidgeEdges({t_order, t_outflow}) {
        let {G} = this;
        let e_filter = new Int8Array(G.edges.length);
        for (let e = 0; e < G.edges.length; e++) {
            let t1 = t_index(e),
                t2 = t_index(G.opposites[e]);
            if (t_outflow[t1] != t2 && t_outflow[t2] != t1) { e_filter[e] = 1; }
        }
        return this.drawBlackEdges({t_order}, 'hsl(0,0%,50%)', 300/CANVASSIZE, e_filter);
    }
    
    drawWatershedEdges({t_order, t_watershed}) {
        let {G} = this;
        let e_filter = new Int8Array(G.edges.length);
        for (let e = 0; e < G.edges.length; e++) {
            let t1 = t_index(e),
                t2 = t_index(G.opposites[e]);
            if (t_watershed[t1] != t_watershed[t2]) { e_filter[e] = 1; }
        }
        return this.drawBlackEdges({t_order}, 'hsl(0,0%,100%)', 600/CANVASSIZE, e_filter);
    }
            
    drawRivers({t_outflow, t_watershed, t_watershed_flux, t_priority, t_strahler, t_order}, color=null) {
        let {G, ctx, t_range} = this;
        if (!t_watershed) { t_watershed = []; }
        if (!t_watershed_flux) { t_watershed_flux = []; }
        let watershed_colors = [];

        ctx.lineWidth = 1200/CANVASSIZE;
        for (let i = t_range[0]; i < t_range[1]; i++) {
            let t_current = t_order[i];
            let watershed = t_watershed[t_current] || 0;
            if (t_strahler) {
                ctx.lineWidth = 0.5 + t_strahler[t_current] * 600/CANVASSIZE;
            }
            if (color !== null) {
                ctx.strokeStyle = color;
            } else if (t_priority && t_priority[t_current]) {
                ctx.strokeStyle = "blue";
            } else if (watershed === 0) {
                ctx.strokeStyle = "hsl(240,50%,50%)";
            } else {
                if (!watershed_colors[watershed]) {
                    let coords = G.t_coords[watershed];
                    let angle = Math.PI + Math.atan2(coords[1]-500, coords[0]-500);
                    let hue = ((angle*180/Math.PI + 60) | 0) % 360;
                    let bri = (20 + Math.min(10, Math.abs(hue-120)/12)) | 0;
                    watershed_colors[watershed] = `hsl(${hue},75%,${bri}%)`;
                }
                ctx.strokeStyle = watershed_colors[watershed];
            }
                
            let t_downstream = t_outflow[t_current];
            if (t_downstream >= 0 && !G.is_ghost_triangle(t_current)) {
                let p1 = G.t_coords[t_current], p2 = G.t_coords[t_downstream];
                ctx.beginPath();
                ctx.moveTo(p1[0], p1[1]);
                ctx.lineTo(p2[0], p2[1]);
                ctx.stroke();
            }
        }
    }
}


function randomFlow(G) {
    let t_outflow = new Int32Array(G.edges.length/3);
    let t_order = [];
    for (let t_current = 0; t_current < G.edges.length / 3; t_current++) {
        let i = Math.floor(Math.random() * 3);
        t_outflow[t_current] = G.t_neighbors(t_current)[i];
        t_order.push(t_current);
    }
    // I could either display it in the order I actually traverse, but
    // that would mean I need to explain how delaunator visits triangles,
    // or instead I could just do left to right. That's simpler. And the
    // order really doesn't matter here.
    t_order.sort((t1, t2) => G.t_coords[t1][0] - G.t_coords[t2][0]);
    return {t_outflow, t_order};
}


/* Breadth first search explores triangles equally */
function bfs(G, seeds) {
    // t_outflow is -1 for unvisited, >=0 for visited
    // t_watershed is where all the water exits into the ocean
    // t_watershed_flux is the number of triangles leading to this watershed
    let t_outflow = new Int32Array(G.edges.length/3);
    let t_watershed = new Int32Array(G.edges.length/3);
    let t_watershed_flux = [];
    t_outflow.fill(-1);
    t_watershed.fill(-1);
    seeds.forEach((t) => { t_watershed[t] = t; t_outflow[t] = t; t_watershed_flux[t] = 0; });

    let t_queue = seeds.concat([]);
    for (let i = 0; i < t_queue.length; i++) {
        let t_current = t_queue[i];
        let j_start = Math.floor(Math.random() * 3);
        for (let j = 0; j < 3; j++) {
            let t_neighbor = t_index(G.opposites[3*t_current + (j+j_start)%3]);
            if (t_outflow[t_neighbor] === -1) {
                t_outflow[t_neighbor] = t_current;
                t_watershed[t_neighbor] = t_watershed[t_current];
                t_watershed_flux[t_watershed[t_neighbor]]++;
                t_queue.push(t_neighbor);
            }
        }
    }
    return {t_outflow, t_watershed, t_watershed_flux, t_order: t_queue};
}


/* Prefer picking elements of the queue with a lower priority */
function biased_search(G, seeds, t_priority) {
    let t_outflow = new Int32Array(G.edges.length/3);
    let t_watershed = new Int32Array(G.edges.length/3);
    let t_watershed_flux = [];
    t_outflow.fill(-1);
    t_watershed.fill(-1);
    seeds.forEach((t) => { t_watershed[t] = t; t_outflow[t] = t; t_watershed_flux[t] = 0; });
    let t_queue = seeds.concat([]);
    for (let i = 0; i < t_queue.length; i++) {
        // No longer just a queue, let's pick in a biased way
        let pivot_step = Math.ceil((t_queue.length-i) / 4);
        for (let pivot = t_queue.length-1; pivot > i; pivot -= pivot_step) {
            if (t_priority[t_queue[pivot]] < t_priority[t_queue[i]]) {
                let swap = t_queue[pivot];
                t_queue[pivot] = t_queue[i];
                t_queue[i] = swap;
            }
        }
        
        let t_current = t_queue[i];
        for (let j = 0; j < 3; j++) {
            let t_neighbor = t_index(G.opposites[3*t_current + j]);
            if (t_outflow[t_neighbor] === -1) {
                t_outflow[t_neighbor] = t_current;
                t_watershed[t_neighbor] = t_watershed[t_current];
                t_watershed_flux[t_watershed[t_neighbor]]++;
                t_queue.push(t_neighbor);
            }
        }
    }
    return {t_outflow, t_watershed, t_watershed_flux, t_order: t_queue};
}


/* Priority queue based search -- priorities should be integers */
function priority_search(G, seeds, t_priority, min_priority, max_priority) {
    let t_outflow = new Int32Array(G.edges.length/3);
    let t_watershed = new Int32Array(G.edges.length/3);
    let t_watershed_flux = [];
    t_outflow.fill(-1);
    t_watershed.fill(-1);
    seeds.forEach((t) => { t_watershed[t] = t; t_outflow[t] = t; t_watershed_flux[t] = 0; });
    
    let t_queue = []; // a queue per priority
    let queue_positions = []; // an index per priority
    for (let priority = min_priority; priority <= max_priority; priority++) {
        t_queue[priority] = [];
        queue_positions[priority] = 0;
    }
    let current_priority = min_priority;
    t_queue[min_priority] = seeds.concat([]);
    let t_order = seeds.concat([]);
    
    while (current_priority <= max_priority) {
        if (queue_positions[current_priority] >= t_queue[current_priority].length) {
            // Out of elements at the current priority; go to the next higher
            current_priority++;
            continue;
        }

        let random_number = consistent_random(current_priority, queue_positions[current_priority]);
        swap_with_random_pivot(t_queue[current_priority], queue_positions[current_priority], t_queue[current_priority].length, random_number);
        let t_current = t_queue[current_priority][queue_positions[current_priority]];
        queue_positions[current_priority]++;
        for (let j = 0; j < 3; j++) {
            let t_neighbor = t_index(G.opposites[3*t_current + j]);
            if (t_outflow[t_neighbor] === -1) {
                t_outflow[t_neighbor] = t_current;
                t_watershed[t_neighbor] = t_watershed[t_current];
                t_watershed_flux[t_watershed[t_neighbor]]++;
                t_order.push(t_neighbor);
                
                let new_priority = t_priority[t_neighbor];
                t_queue[new_priority].push(t_neighbor);
                if (new_priority < current_priority) { current_priority = new_priority; }
            }
        }
    }
    return {t_outflow, t_watershed, t_watershed_flux, t_order};
}


function makeNoiseFunction() {
    let noise = new SimplexNoise();
    return function(x, y) { // x,y between 0.0 and 1.0
        return (noise.noise2D(1.5 * x, 2.5 * y)
                + 0.5 * noise.noise2D(100 + 4.5 * x, 100 + 3.5 * y)
                + 0.5 * noise.noise2D(200 + 2.5 * x, 200 + 6.5 * y));
    };
}


function assignElevation(G, getElevation) {
    let t_elevation = new Float32Array(G.edges.length/3);
    for (let t = 0; t < G.edges.length / 3; t++) {
        let [x, y] = G.t_coords[t];
        t_elevation[t] = getElevation(x / 1000, y / 1000);
    }
    return t_elevation;
}


function redrawOnClick(id, fn) {
    let canvas = document.getElementById(id);
    canvas.className = "clickable";
    canvas.addEventListener('click', fn, false);
    canvas.addEventListener('dblclick', fn, false);
    fn();
}

/*
function readMapImage() {
    // By comparing the parsed image with and without rivers, we can
    // distinguish the blue for oceans/lakes and blue for rivers. The
    // oceans/lakes will be seed points whereas all blue points will
    // affect the search priority.
    let img1 = document.getElementById('map-parsed-without-rivers');
    let img2 = document.getElementById('map-parsed');
    if (!img1.complete || !img2.complete) {
        setTimeout(readMapImage, 100);
        return;
    }
    processMapImage(img1, (getPixel1) => {
        processMapImage(img2, (getPixel2) => {
            function getPixel3(x, y) {
                // sample multiple points to make sure we find the rivers
                let e = Infinity;
                for (let xx = x - 0.005; xx <= x + 0.005; xx += 0.0025) {
                    for (let yy = y - 0.005; yy <= y + 0.005; yy += 0.0025) {
                        let ee = getPixel2(xx, yy);
                        if (ee < e) { e = ee; }
                    }
                }
                return e;
            }
                    
            let t_elevation1 = assignElevation(G, getPixel1);
            let t_elevation2 = assignElevation(G, getPixel3);
            let seeds = [];
            for (let t = 0; t < G.edges.length / 3; t++) {
                let [x, y] = G.t_coords[t];
                if (G.is_ghost_triangle(t) || getPixel1(x/1000, y/1000) == 0) {
                    seeds.push(t);
                }
            }

            let results1 = priority_search(G, seeds, t_elevation1, 0, 2);
            let results2 = priority_search(G, seeds, t_elevation2, 0, 2);
            results1.t_strahler = assignRiverSizes(G, results1);
            results2.t_strahler = assignRiverSizes(G, results2);
            new Diagram('diagram-sketch', G)
                .drawRivers(results1, 'hsl(180,30%,30%)');
            new Diagram('diagram-sketch-with-rivers', G)
                .drawRivers(results2, 'hsl(180,30%,30%)');
        });
    });
}

function processMapImage(img, callback) {
    let canvas = document.createElement('canvas');
    let w = canvas.width = img.naturalWidth || img.width;
    let h = canvas.height = img.naturalHeight || img.height;
    let ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    let rgba = ctx.getImageData(0, 0, w, h).data;
    function getPixel(x, y) { // where x,y between 0.0 and 1.0
        let ix = (x * w) | 0;
        if (ix < 0) { ix = 0; } else if (ix >= w) { ix = w-1; }
        let iy = (y * h) | 0;
        if (iy < 0) { iy = 0; } else if (iy >= h) { iy = h-1; }
        
        let i = 4 * (iy * w + ix);
        let r = rgba[i], g = rgba[i+1], b = rgba[i+2];
        let e = 1; // default is savannah
        if (b > 100 && r < 100 && g < 100) { e = 0; } // water
        if (r > 85 && b < 50) { e = 2; } // mountain
        if (r > 200) { e = 1; } // desert
        return e;
    }

    callback(getPixel);
}
*/


let G0 = new DualGraph(HECTOPOINTS);
/*
let diagram_random = new Diagram('diagram-random', G0);
redrawOnClick('diagram-random', () => {
    let results = randomFlow(G0);
    diagram_random.animate(() =>
                    diagram_random
                    .drawBlackEdges(results)
                    .drawRivers(results));
});
let diagram_bfs = new Diagram('diagram-bfs-ordering', G);
redrawOnClick('diagram-bfs-ordering', () => {
    let results = bfs(G, G.t_polygon(G.ghostVertex));
    diagram_bfs.animate(() =>
                    diagram_bfs
                    .drawRidgeEdges(results)
                    .drawWatershedEdges(results)
                    .drawRivers(results));
});
*/
let diagram_biased = new Diagram('diagram-noise-ordering', G);
redrawOnClick('diagram-noise-ordering', () => {
    let t_elevation = assignElevation(G, makeNoiseFunction());
    let results = biased_search(G, G.t_polygon(G.ghostVertex), t_elevation);
    diagram_biased.animate(() =>
                    diagram_biased
                    .drawRidgeEdges(results)
                    .drawWatershedEdges(results)
                    .drawRivers(results));
});
/*
let diagram_strahler = new Diagram('diagram-strahler', G);
redrawOnClick('diagram-strahler', () => {
    let t_elevation = assignElevation(G, makeNoiseFunction());
    let results = biased_search(G, G.t_polygon(G.ghostVertex), t_elevation);
    results.t_strahler = assignRiverSizes(G, results);
    diagram_strahler.animate(() =>
                    diagram_strahler
                    .drawWatershedEdges(results)
                    .drawRivers(results));
});


readMapImage();
*/


function assignRiverSizes(G, generated) {
    // NOTE: t_order forwards visits parents before children; we want
    // to visit children before parents
    let t_strahler = new Int8Array(G.edges.length/3);
    for (let i = generated.t_order.length - 1; i >= 0; i--) {
        let t1 = generated.t_order[i];
        let t2 = generated.t_outflow[t1];
        if (t_strahler[t1] === 0) { t_strahler[t1] = 1; } // water source
        if (t_strahler[t1] === t_strahler[t2]) {
            t_strahler[t2]++;
        } else if (t_strahler[t1] > t_strahler[t2]) {
            t_strahler[t2] = t_strahler[t1];
        }
    }
    return t_strahler;
}

/*
function makeRiverDrawing(G) {
    let canvas = document.getElementById('diagram-sketch-rivers');
    let ctx = canvas.getContext('2d');
    let t_elevation = new Float32Array(G.edges.length/3);
    let t_priority = new Float32Array(G.edges.length/3);
    let e_priority = new Float32Array(G.edges.length);
    t_elevation.fill(1);
    
    makeDraggable(canvas, canvas, handleDrag);

    function redraw() {
        let results = priority_search(G, G.t_polygon(G.ghostVertex), t_elevation, 0, 1);
        results.t_strahler = assignRiverSizes(G, results);
        results.t_priority = t_priority;
        new Diagram('diagram-sketch-rivers', G)
            .drawBlackEdges(results, 'white', 0.5, e_priority)
            .drawRivers(results);
    }
    
    function markEdges(x1, y1, x2, y2) {
        let num_marked = 0;
        for (let e = 0; e < G.edges.length; e++) {
            if (G.is_ghost_edge(e)) { continue; }
            let t1 = t_index(e), coords1 = G.t_coords[t1];
            let t2 = t_index(G.opposites[e]), coords2 = G.t_coords[t2];
            let [ua, ub] = segment_segment_intersection(
                x1, y1, x2, y2, coords1[0], coords1[1], coords2[0], coords2[1]);
            if (ua <= 0.0 && ub <= 1.5) {
                e_priority[e] = 1;
                t_elevation[t1] = 0;
                t_elevation[t2] = 0;
                t_priority[t1] = 1;
                t_priority[t2] = 1;
                num_marked++;
            }
        }
        if (num_marked > 0) { redraw(); }
    }
                
    function handleDrag(begin, current, state) {
        if (state !== null) {
            let x1 = state.x * 1000/canvas.clientWidth,
                y1 = state.y * 1000/canvas.clientHeight,
                x2 = current.x * 1000/canvas.clientWidth,
                y2 = current.y * 1000/canvas.clientHeight;
            markEdges(x1, y1, x2, y2);
        }
        return current;
    }

    redraw();
}

makeRiverDrawing(G);
*/

