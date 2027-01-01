// Membership comes from factory snapshots, never from opening a floor.
export class RoomPresence {
  constructor(now = Date.now) { this.now = now; this.rooms = new Map(); this.ready = false; }
  observe(projects) {
    const live = new Set(), baseline = !this.ready; this.ready = true;
    for (const p of projects) {
      live.add(p.key); const ids = new Set((p.agents || []).filter(a => !a.boss).map(a => a.id)), previous = this.rooms.get(p.key), arrivals = previous?.arrivals || new Map();
      for (const id of arrivals.keys()) if (!ids.has(id)) arrivals.delete(id);
      if (previous) for (const id of ids) if (!previous.ids.has(id)) arrivals.set(id, this.now());
      if (!previous && !baseline) for (const id of ids) arrivals.set(id, this.now());
      this.rooms.set(p.key, { ids, arrivals });
    }
    for (const key of this.rooms.keys()) if (!live.has(key)) this.rooms.delete(key);
  }
  claimArrival(floor, id) {
    const arrivals = this.rooms.get(floor)?.arrivals, at = arrivals?.get(id);
    arrivals?.delete(id);
    return at !== undefined && this.now() - at < 15000;
  }
}
