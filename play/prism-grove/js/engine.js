/* Prism Grove deterministic puzzle engine. No network, storage or DOM access. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PGEngine = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LEVEL_COUNT = 180;
  const SAVE_VERSION = 1;
  const MAX_COUNTER = 1000000;
  const DIRECTIONS = Object.freeze([1, 2, 4, 8]);
  const OPPOSITE = Object.freeze([4, 8, 1, 2]);
  // Every pack and theme is free for every player; nothing is sold.
  const PACKS = Object.freeze([
    Object.freeze({ id: 'free', name: 'Forest Grove', start: 1, end: 60 }),
    Object.freeze({ id: 'aurora', name: 'Aurora Trails', start: 61, end: 120 }),
    Object.freeze({ id: 'solstice', name: 'Solstice Peaks', start: 121, end: 180 })
  ]);
  const THEMES = Object.freeze([
    Object.freeze({ id: 'forest', name: 'Forest' }),
    Object.freeze({ id: 'aurora', name: 'Aurora' }),
    Object.freeze({ id: 'dusk', name: 'Dusk' }),
    Object.freeze({ id: 'sand', name: 'Sand' })
  ]);
  const levelCache = new Map();
  const dailyCache = new Map();

  function isRecord(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function integerArray(values, length, min, max) {
    if (!Array.isArray(values) || values.length !== length) return false;
    for (let index = 0; index < length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(values, index) || !Number.isInteger(values[index]) ||
        values[index] < min || values[index] > max) return false;
    }
    return true;
  }

  function seedOf(text) {
    let seed = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      seed ^= text.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    return seed >>> 0;
  }

  function randomFrom(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(values, random) {
    const copy = values.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const item = copy[i]; copy[i] = copy[j]; copy[j] = item;
    }
    return copy;
  }

  function rotate(mask, turns) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 15) throw new RangeError('Mask must be an integer from 0 to 15.');
    if (!Number.isSafeInteger(turns)) throw new RangeError('Turns must be a safe integer.');
    const shift = ((turns % 4) + 4) % 4;
    return ((mask << shift) | (mask >>> (4 - shift))) & 15;
  }

  function neighbor(index, direction, size) {
    const row = Math.floor(index / size), col = index % size;
    if (direction === 0) return row > 0 ? index - size : -1;
    if (direction === 1) return col + 1 < size ? index + 1 : -1;
    if (direction === 2) return row + 1 < size ? index + size : -1;
    return col > 0 ? index - 1 : -1;
  }

  function neighbors(index, size) {
    const result = [];
    for (let direction = 0; direction < 4; direction += 1) {
      const next = neighbor(index, direction, size);
      if (next >= 0) result.push(next);
    }
    return result;
  }

  function connect(masks, a, b, size) {
    let direction;
    if (b === a - size) direction = 0;
    else if (b === a + 1 && Math.floor(a / size) === Math.floor(b / size)) direction = 1;
    else if (b === a + size) direction = 2;
    else if (b === a - 1 && Math.floor(a / size) === Math.floor(b / size)) direction = 3;
    else throw new Error('Tree edge is not adjacent.');
    masks[a] |= DIRECTIONS[direction];
    masks[b] |= OPPOSITE[direction];
  }

  // Depth-first trees produce winding trails; random frontier trees produce
  // branching canopies. Wilson's loop-erased walks supply less biased groves.
  function makeTree(size, mode, random) {
    const count = size * size;
    const masks = Array(count).fill(0);
    const visited = Array(count).fill(false);
    const root = Math.floor(random() * count);
    visited[root] = true;
    if (mode === 0) {
      const stack = [root];
      while (stack.length) {
        const current = stack[stack.length - 1];
        const options = neighbors(current, size).filter(i => !visited[i]);
        if (!options.length) { stack.pop(); continue; }
        const next = options[Math.floor(random() * options.length)];
        connect(masks, current, next, size);
        visited[next] = true;
        stack.push(next);
      }
    } else if (mode === 1) {
      const frontier = neighbors(root, size).map(i => [root, i]);
      while (frontier.length) {
        const pick = Math.floor(random() * frontier.length);
        const edge = frontier[pick];
        frontier[pick] = frontier[frontier.length - 1]; frontier.pop();
        if (visited[edge[1]]) continue;
        connect(masks, edge[0], edge[1], size);
        visited[edge[1]] = true;
        for (const next of neighbors(edge[1], size)) {
          if (!visited[next]) frontier.push([edge[1], next]);
        }
      }
    } else {
      for (const start of shuffled(Array.from({ length: count }, (_, i) => i), random)) {
        if (visited[start]) continue;
        const path = [start];
        const positions = new Map([[start, 0]]);
        let current = start;
        let steps = 0;
        while (!visited[current]) {
          if (++steps > 100000) throw new Error('Unexpected random walk length.');
          const options = neighbors(current, size);
          const next = options[Math.floor(random() * options.length)];
          if (positions.has(next)) {
            const keep = positions.get(next) + 1;
            while (path.length > keep) positions.delete(path.pop());
          } else {
            positions.set(next, path.length);
            path.push(next);
          }
          current = next;
        }
        for (let i = 0; i < path.length - 1; i += 1) {
          connect(masks, path[i], path[i + 1], size);
          visited[path[i]] = true;
        }
      }
    }
    return masks;
  }

  function tutorialTree(id) {
    const size = id === 1 ? 2 : 3;
    const masks = Array(size * size).fill(0);
    const edges = id === 1 ? [[0, 1], [1, 3], [3, 2]] : id === 2 ?
      [[0, 1], [1, 2], [2, 5], [5, 4], [4, 3], [3, 6], [6, 7], [7, 8]] :
      [[0, 1], [1, 2], [1, 4], [4, 3], [4, 5], [3, 6], [5, 8], [8, 7]];
    for (const edge of edges) connect(masks, edge[0], edge[1], size);
    return masks;
  }

  // The board grows with the level and never shrinks (since 1.0.10; before, each pack started smaller again):
  // 2x2 for the first tutorial, 3x3 up to level 10, 4x4 up to 30, 5x5 up to 60, 6x6 up to 110, then 7x7.
  function levelSize(id) {
    if (id === 1) return 2;
    if (id <= 10) return 3;
    if (id <= 30) return 4;
    if (id <= 60) return 5;
    return id <= 110 ? 6 : 7;
  }

  function copyLevel(puzzle) {
    return { id: puzzle.id, size: puzzle.size, source: puzzle.source,
      targets: puzzle.targets.slice(), baseMasks: puzzle.baseMasks.slice(),
      rotations: puzzle.rotations.slice(), par: puzzle.par, pack: puzzle.pack,
      seed: puzzle.seed, generator: puzzle.generator, tutorial: puzzle.tutorial };
  }

  function stepsToSolution(mask, rotation) {
    for (let turns = 0; turns < 4; turns += 1) {
      if (rotate(mask, rotation + turns) === mask) return turns;
    }
    return 0;
  }

  function makeLevel(id, size, seed, pack, tutorial, scrambleAll) {
    const random = randomFrom(seed);
    const mode = seed % 3;
    const baseMasks = tutorial > 0 && tutorial <= 3 ? tutorialTree(tutorial) : makeTree(size, mode, random);
    const rotatable = baseMasks.map((mask, index) => ({ mask, index }))
      .filter(item => item.mask !== 15 && !(tutorial > 0 && tutorial <= 8 && item.index === 0));
    const rotations = Array(size * size).fill(0);
    let scrambleCount = Math.ceil(rotatable.length * (0.65 + random() * 0.25));
    // Campaign levels after the tutorials start with every tile turned away from its place (since 1.0.10).
    if (scrambleAll) scrambleCount = rotatable.length;
    if (tutorial === 1) scrambleCount = 1;
    else if (tutorial === 2) scrambleCount = 3;
    else if (tutorial === 3) scrambleCount = 4;
    else if (tutorial > 3 && tutorial <= 5) scrambleCount = tutorial + 1;
    const candidates = tutorial === 1 ? [{ mask: baseMasks[1], index: 1 }] : shuffled(rotatable, random);
    for (const tile of candidates.slice(0, scrambleCount)) {
      const options = [1, 2, 3].filter(turns => rotate(tile.mask, turns) !== tile.mask);
      // First tap teaches rotation immediately, without three confusing taps.
      rotations[tile.index] = tutorial === 1 ? 3 : options[Math.floor(random() * options.length)];
    }
    const targets = baseMasks.map((mask, index) => ({ mask, index }))
      .filter(item => item.index !== 0 && (item.mask & (item.mask - 1)) === 0)
      .map(item => item.index);
    const par = baseMasks.reduce((sum, mask, index) => sum + stepsToSolution(mask, rotations[index]), 0);
    return { id, size, source: 0, targets, baseMasks, rotations, par, pack, seed,
      generator: tutorial > 0 && tutorial <= 3 ? 'tutorial' : ['trail', 'canopy', 'grove'][mode],
      tutorial: tutorial > 0 && tutorial <= 5 ? tutorial : 0 };
  }

  // Since 1.0.10 the levels after the five tutorials get harder one by one. Each deals PICK_CANDIDATES boards of
  // its size (seed 'PrismGrove/v2/level/<id>/<candidate>') and uses the one whose difficulty() is closest to the
  // level's target on a rising curve; LEVEL_PICKS (one PICK_DIGITS character per level from level 6) holds those
  // choices (scripts/pick_levels.cjs computes them). Levels 1 to 5 are the tutorials of version 1.0.
  const LEVELS_VERSION = 2, FIRST_PICKED = 6;
  const PICK_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', PICK_CANDIDATES = PICK_DIGITS.length;
  const LEVEL_PICKS = '8oe24jl3615fiig9220n39fT38830c6aOhE6Dcq0f84l2y2c81k2brA7un8hhdIDqAx3reBaasUiOc5ugAF5m451o46hUkan04nkitjUbjbc3f2nfUtlf2jvpbal4kwj2cMobp10G0LsxbQypCtPvaBg0A5yuUuUZVGo0gMM1o7FT8Q';

  function packOf(id) {
    return id <= 60 ? 'free' : id <= 120 ? 'aurora' : 'solstice';
  }

  function candidateLevel(id, candidate) {
    return makeLevel(id, levelSize(id), seedOf('PrismGrove/v2/level/' + id + '/' + candidate), packOf(id), id, true);
  }

  function level(id) {
    if (!Number.isInteger(id) || id < 1 || id > LEVEL_COUNT) throw new RangeError('Level must be an integer from 1 to 180.');
    if (!levelCache.has(id)) {
      const pick = id >= FIRST_PICKED ? Math.max(0, PICK_DIGITS.indexOf(LEVEL_PICKS.charAt(id - FIRST_PICKED))) : -1;
      levelCache.set(id, pick >= 0 ? candidateLevel(id, pick)
        : makeLevel(id, levelSize(id), seedOf('PrismGrove/v1/level/' + id), packOf(id), id));
    }
    return copyLevel(levelCache.get(id));
  }

  // ---- difficulty of a board, as a person would solve it
  // Each round fixes every tile that the border and the already fixed neighbours leave with a single orientation
  // (a dead end may not face a fixed dead end, which would close off a pair). A round that fixes nothing is a
  // "hard" step: it needs reasoning over the orientations still open (edge agreement, dead ends, no loops and no
  // closed-off groups). difficulty() grows with the board, the rounds, the hard steps, and with fewer starting
  // tiles (the tiles fixed in the first round).
  function orientationsOf(puzzle) {
    const size = puzzle.size;
    return puzzle.baseMasks.map((mask, index) => {
      const list = [];
      for (let turns = 0; turns < 4; turns += 1) {
        const value = rotate(mask, turns);
        if (list.indexOf(value) >= 0) continue;
        let fits = true;
        for (let direction = 0; direction < 4; direction += 1) {
          if ((value & DIRECTIONS[direction]) && neighbor(index, direction, size) < 0) fits = false;
        }
        if (fits) list.push(value);
      }
      return list;
    });
  }

  function bits(mask) {
    return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
  }

  // Narrows the open orientations until nothing changes; false on a contradiction.
  function narrow(options, size) {
    const count = size * size;
    let changed = true;
    while (changed) {
      changed = false;
      for (let index = 0; index < count; index += 1) {
        const keep = options[index].filter(value => {
          for (let direction = 0; direction < 4; direction += 1) {
            const next = neighbor(index, direction, size);
            if (next < 0) continue;
            const open = Boolean(value & DIRECTIONS[direction]);
            if (!options[next].some(other => Boolean(other & OPPOSITE[direction]) === open)) return false;
            if (open && count > 2 && bits(value) === 1 && options[next].every(other => bits(other) === 1)) return false;
          }
          return true;
        });
        if (!keep.length) return false;
        if (keep.length < options[index].length) { options[index] = keep; changed = true; }
      }
      const fixed = options.map(list => list.length === 1 ? list[0] : -1);
      const seen = Array(count).fill(false);
      for (let start = 0; start < count; start += 1) {
        if (seen[start] || fixed[start] < 0) continue;
        const stack = [start];
        seen[start] = true;
        let open = false, tiles = 0, links = 0;
        while (stack.length) {
          const current = stack.pop();
          tiles += 1;
          for (let direction = 0; direction < 4; direction += 1) {
            if (!(fixed[current] & DIRECTIONS[direction])) continue;
            const next = neighbor(current, direction, size);
            if (next < 0) return false;
            if (fixed[next] < 0) { open = true; continue; }
            links += 1;
            if (!seen[next]) { seen[next] = true; stack.push(next); }
          }
        }
        if (links / 2 >= tiles || (!open && tiles < count)) return false;
      }
    }
    return true;
  }

  function solveRounds(puzzle) {
    const size = puzzle.size, count = size * size, options = orientationsOf(puzzle);
    const fixed = options.map(list => list.length === 1 ? list[0] : -1);
    let solved = fixed.filter(value => value >= 0).length, rounds = 0, hard = 0, starts = 0;
    while (solved < count && rounds < 4 * count) {
      rounds += 1;
      const now = [];
      for (let index = 0; index < count; index += 1) {
        if (fixed[index] >= 0) continue;
        const fits = options[index].filter(value => {
          for (let direction = 0; direction < 4; direction += 1) {
            const next = neighbor(index, direction, size);
            if (next < 0 || fixed[next] < 0) continue;
            const open = Boolean(value & DIRECTIONS[direction]);
            if (Boolean(fixed[next] & OPPOSITE[direction]) !== open) return false;
            if (open && count > 2 && bits(value) === 1 && bits(fixed[next]) === 1) return false;
          }
          return true;
        });
        if (fits.length === 1) now.push([index, fits[0]]);
      }
      if (rounds === 1) starts = now.length;
      if (now.length) {
        for (const [index, value] of now) { fixed[index] = value; options[index] = [value]; }
        solved += now.length;
        continue;
      }
      hard += 1;
      for (let index = 0; index < count; index += 1) if (fixed[index] >= 0) options[index] = [fixed[index]];
      narrow(options, size);
      let gained = 0;
      for (let index = 0; index < count; index += 1) {
        if (fixed[index] < 0 && options[index].length === 1) { fixed[index] = options[index][0]; gained += 1; }
      }
      if (!gained) {
        // Still open: a guess, counted as two more hard steps (the stored solution decides it).
        let best = -1;
        for (let index = 0; index < count; index += 1) {
          if (fixed[index] < 0 && (best < 0 || options[index].length < options[best].length)) best = index;
        }
        fixed[best] = puzzle.baseMasks[best];
        options[best] = [fixed[best]];
        gained = 1;
        hard += 2;
      }
      solved += gained;
    }
    return { rounds, hard, starts };
  }

  function difficulty(puzzle) {
    const count = puzzle.size * puzzle.size, solve = solveRounds(puzzle);
    return Math.round(10 * (count * 0.5 + solve.rounds * 3 + solve.hard * 8 + 2 * count / Math.max(1, solve.starts))) / 10;
  }

  function validDate(dateString) {
    if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return false;
    const year = Number(dateString.slice(0, 4)), month = Number(dateString.slice(5, 7)), day = Number(dateString.slice(8, 10));
    if (year < 2000 || year > 2199 || month < 1 || month > 12 || day < 1) return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  }

  function daily(dateString) {
    if (!validDate(dateString)) throw new RangeError('Daily date must be a real YYYY-MM-DD date in 2000..2199.');
    if (!dailyCache.has(dateString)) {
      const seed = seedOf('PrismGrove/v1/daily/' + dateString);
      dailyCache.set(dateString, makeLevel('daily-' + dateString, 5 + seed % 2, seed, 'free', 0));
      if (dailyCache.size > 32) dailyCache.delete(dailyCache.keys().next().value);
    }
    return copyLevel(dailyCache.get(dateString));
  }

  function checkPuzzle(puzzle, rotations) {
    if (!puzzle || !Number.isInteger(puzzle.size) || puzzle.size < 2 || puzzle.size > 7) throw new TypeError('Invalid puzzle size.');
    const count = puzzle.size * puzzle.size;
    if (!integerArray(puzzle.baseMasks, count, 1, 15)) throw new TypeError('Invalid puzzle masks.');
    if (!Number.isInteger(puzzle.source) || puzzle.source < 0 || puzzle.source >= count) throw new TypeError('Invalid puzzle source.');
    if (!Array.isArray(puzzle.targets) || puzzle.targets.length > count ||
      !integerArray(puzzle.targets, puzzle.targets.length, 0, count - 1) ||
      new Set(puzzle.targets).size !== puzzle.targets.length) throw new TypeError('Invalid puzzle targets.');
    if (!integerArray(rotations, count, 0, 3)) throw new TypeError('Invalid puzzle rotations.');
  }

  function evaluate(puzzle, rotations) {
    checkPuzzle(puzzle, rotations);
    const masks = puzzle.baseMasks.map((mask, index) => rotate(mask, rotations[index]));
    const lit = Array(masks.length).fill(false);
    const queue = [puzzle.source];
    lit[puzzle.source] = true;
    let leaks = 0;
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      for (let direction = 0; direction < 4; direction += 1) {
        if (!(masks[current] & DIRECTIONS[direction])) continue;
        const next = neighbor(current, direction, puzzle.size);
        if (next < 0 || !(masks[next] & OPPOSITE[direction])) { leaks += 1; continue; }
        if (!lit[next]) { lit[next] = true; queue.push(next); }
      }
    }
    const litTargets = puzzle.targets.reduce((sum, index) => sum + Number(lit[index]), 0);
    return { lit, won: queue.length === masks.length && leaks === 0 && litTargets === puzzle.targets.length,
      litTargets, litCount: queue.length, leaks };
  }

  /* Every valid solution of a puzzle (the stored one first). Board generation is frozen; this only
   * lets hints follow the solution the player is closest to. Bounded and cached per puzzle. */
  const SOLUTION_LIMIT = 8, SEARCH_LIMIT = 300000, solutionCache = new Map();
  function allLit(masks, puzzle) {
    const seen = Array(masks.length).fill(false), queue = [puzzle.source];
    seen[puzzle.source] = true;
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      for (let direction = 0; direction < 4; direction += 1) {
        if (!(masks[current] & DIRECTIONS[direction])) continue;
        const next = neighbor(current, direction, puzzle.size);
        if (next >= 0 && !seen[next]) { seen[next] = true; queue.push(next); }
      }
    }
    return queue.length === masks.length;
  }
  function solutionsOf(puzzle) {
    const key = puzzle.size + ':' + puzzle.source + ':' + puzzle.baseMasks.join(',');
    if (solutionCache.has(key)) return solutionCache.get(key);
    const size = puzzle.size, count = size * size;
    const options = puzzle.baseMasks.map((mask, index) => {
      const row = Math.floor(index / size), col = index % size, list = [];
      for (let turns = 0; turns < 4; turns += 1) {
        const value = rotate(mask, turns);
        if (list.indexOf(value) >= 0) continue;
        if ((row === 0 && (value & 1)) || (col === size - 1 && (value & 2)) || (row === size - 1 && (value & 4)) || (col === 0 && (value & 8))) continue;
        list.push(value);
      }
      return list;
    });
    const stored = puzzle.baseMasks.slice(), found = [stored], current = Array(count);
    let nodes = 0;
    const same = (a, b) => a.every((value, index) => value === b[index]);
    (function place(index) {
      if (found.length >= SOLUTION_LIMIT || nodes > SEARCH_LIMIT) return;
      if (index === count) {
        if (allLit(current, puzzle) && !found.some(existing => same(existing, current))) found.push(current.slice());
        return;
      }
      const row = Math.floor(index / size), col = index % size;
      for (const value of options[index]) {
        nodes += 1;
        if (row > 0 && Boolean(value & 1) !== Boolean(current[index - size] & 4)) continue;
        if (col > 0 && Boolean(value & 8) !== Boolean(current[index - 1] & 2)) continue;
        current[index] = value;
        place(index + 1);
        if (found.length >= SOLUTION_LIMIT || nodes > SEARCH_LIMIT) return;
      }
    }(0));
    if (solutionCache.size >= 64) solutionCache.delete(solutionCache.keys().next().value);
    solutionCache.set(key, found);
    return found;
  }

  function hint(puzzle, rotations) {
    checkPuzzle(puzzle, rotations);
    const state = evaluate(puzzle, rotations);
    if (state.won) return null;
    // Aim at the solution the board is closest to (the stored one wins ties), so a player who
    // built a different valid network is never pushed to undo correct work.
    const masks = puzzle.baseMasks.map((mask, index) => rotate(mask, rotations[index]));
    let target = null, fewest = Infinity;
    for (const solution of solutionsOf(puzzle)) {
      let wrong = 0;
      for (let index = 0; index < solution.length; index += 1) if (masks[index] !== solution[index]) wrong += 1;
      if (wrong < fewest) { fewest = wrong; target = solution; }
    }
    // Fix the first wrong tile in that solution's source-outward traversal, which grows the lit network.
    const queue = [puzzle.source], visited = new Set(queue);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      if (masks[current] !== target[current]) {
        for (let taps = 1; taps <= 4; taps += 1) {
          const rotation = (rotations[current] + taps) % 4;
          if (rotate(puzzle.baseMasks[current], rotation) === target[current]) return { index: current, rotation };
        }
      }
      for (let direction = 0; direction < 4; direction += 1) {
        if (!(target[current] & DIRECTIONS[direction])) continue;
        const next = neighbor(current, direction, puzzle.size);
        if (next >= 0 && !visited.has(next)) { visited.add(next); queue.push(next); }
      }
    }
    return null;
  }

  function stars(moves, par, hints) {
    if (!Number.isSafeInteger(moves) || moves < 0 || !Number.isSafeInteger(par) || par < 1 ||
      !Number.isSafeInteger(hints) || hints < 0) throw new RangeError('Stars require nonnegative integer moves/hints and positive par.');
    if (hints === 0 && moves <= par) return 3;
    if (hints <= 2 && moves <= Math.ceil(par * 1.5) + 2) return 2;
    return 1;
  }

  function puzzleForKey(key) {
    if (/^(?:[1-9]|[1-9]\d|1[0-7]\d|180)$/.test(key)) return level(Number(key));
    if (key.startsWith('daily-') && validDate(key.slice(6))) return daily(key.slice(6));
    return null;
  }

  function safeCounter(value, fallback) {
    return Number.isSafeInteger(value) && value >= 0 && value <= MAX_COUNTER ? value : fallback;
  }

  function sanitizeSave(raw) {
    // Only data fields are copied. Native age state never comes from this
    // object. JSON strings are accepted for convenient safe loading.
    if (typeof raw === 'string') {
      if (raw.length > 2000000) raw = null;
      else { try { raw = JSON.parse(raw); } catch (_) { raw = null; } }
    }
    if (!isRecord(raw)) raw = {};
    // Campaign boards saved before 1.0.10 belong to the levels of version 1 and start over on the new ones
    // (the five tutorials did not change); completed levels, their stars and the hint counters stay.
    const sameLevels = raw.levels === LEVELS_VERSION;
    const result = { version: SAVE_VERSION, levels: LEVELS_VERSION, language: raw.language === 'he' ? 'he' : 'en',
      theme: THEMES.some(theme => theme.id === raw.theme) ? raw.theme : 'forest',
      ageBand: ['under13', 'teen', 'adult', 'unknown'].includes(raw.ageBand) ? raw.ageBand : null,
      completed: {}, boards: {}, lastLevel: 1 };
    const desiredLast = typeof raw.lastLevel === 'number' || typeof raw.lastLevel === 'string' ? String(raw.lastLevel) : '';
    const lastPuzzle = puzzleForKey(desiredLast);
    if (lastPuzzle) result.lastLevel = lastPuzzle.id;
    const records = isRecord(raw.completed) ? raw.completed : {};
    const boards = isRecord(raw.boards) ? raw.boards : {};
    // Retain all campaign levels and the most recent seven daily saves. The
    // active daily is retained even when opening an older challenge.
    const keys = Array.from(new Set(Object.keys(records).concat(Object.keys(boards))))
      .filter(key => key.length <= 16 && (/^(?:[1-9]|[1-9]\d|1[0-7]\d|180)$/.test(key) ||
        (key.startsWith('daily-') && validDate(key.slice(6)))));
    const dailyKeys = keys.filter(key => key.startsWith('daily-')).sort().reverse();
    const retainedDaily = new Set(dailyKeys.slice(0, 7));
    if (typeof result.lastLevel === 'string') retainedDaily.add(result.lastLevel);
    for (const key of keys) {
      if (key.startsWith('daily-') && !retainedDaily.has(key)) continue;
      const puzzle = puzzleForKey(key);
      if (!puzzle) continue;
      const record = records[key];
      if (isRecord(record) && Number.isInteger(record.stars) && record.stars >= 1 && record.stars <= 3 &&
        safeCounter(record.bestMoves, -1) >= 0) {
        result.completed[key] = { stars: record.stars, bestMoves: record.bestMoves };
      }
      const board = boards[key];
      if (!isRecord(board)) continue;
      const validRotations = (sameLevels || key.startsWith('daily-') || Number(key) < FIRST_PICKED) &&
        integerArray(board.rotations, puzzle.size * puzzle.size, 0, 3);
      result.boards[key] = {
        rotations: validRotations ? board.rotations.slice() : puzzle.rotations.slice(),
        moves: validRotations ? safeCounter(board.moves, 0) : 0,
        hintsUsed: validRotations ? safeCounter(board.hintsUsed, 0) : 0,
        rewardHints: safeCounter(board.rewardHints, 0),
        spentHints: safeCounter(board.spentHints, 0)
      };
    }
    return result;
  }

  return Object.freeze({ VERSION: '1.0.0', SAVE_VERSION, LEVELS_VERSION, LEVEL_COUNT, PACKS, THEMES, FIRST_PICKED,
    PICK_CANDIDATES, PICK_DIGITS, LEVEL_PICKS, rotate, level, daily, evaluate, hint, stars, sanitizeSave, levelSize, candidateLevel,
    solveRounds, difficulty });
}));
