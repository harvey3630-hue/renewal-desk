// Thin wrapper over Forge Key-Value Store (@forge/kvs). Requires the storage:app scope.
import { kvs, WhereConditions } from '@forge/kvs';

export function createStore() {
  return {
    get: (key) => kvs.get(key),
    set: (key, value) => kvs.set(key, value),
    delete: (key) => kvs.delete(key),
    async list(prefix) {
      const out = [];
      let cursor;
      do {
        let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
        if (cursor) q = q.cursor(cursor);
        const page = await q.getMany();
        out.push(...page.results.map((r) => ({ key: r.key, value: r.value })));
        cursor = page.nextCursor;
      } while (cursor);
      return out;
    },
  };
}
