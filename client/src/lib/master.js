import { useEffect, useState } from 'react';
import { api } from './api';

/** Muat data induk (kategori, lokasi, pembekal, jabatan, senarai rujukan) */
export function useMaster(keys = ['categories', 'locations', 'suppliers', 'lookups', 'departments']) {
  const [m, setM] = useState({ categories: [], locations: [], suppliers: [], departments: [], lookups: { UNIT: [], JENIS_TERIMAAN: [], JENIS_PERGERAKAN: [], KUMPULAN_STOK: [] }, loaded: false });
  const k = keys.join(',');
  useEffect(() => {
    let alive = true;
    Promise.all(keys.map((x) => api.get(x === 'lookups' ? '/master/lookups' : `/master/${x}`).then((d) => [x, d]).catch(() => [x, null])))
      .then((pairs) => { if (alive) setM((old) => ({ ...old, ...Object.fromEntries(pairs.filter((p) => p[1])), loaded: true })); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  return m;
}
