import {createRound,readProfile,recordStroke,shopAction} from './career.mjs';

const PROFILE = 'boofio';
const STORES = ['profiles','rounds','days'];
// Submit dependent requests directly from IDB callbacks so the transaction remains active.
function transact(db, stores, mode, work) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(stores,mode);
    let result;
    let problem;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(problem ?? tx.error ?? new Error('Career transaction aborted'));
    function guarded(fn) {
      try { fn(); } catch (err) {
        problem = err;
        tx.abort();
      }
    }
    const io = {
      get(store,key,next) {
        const req = tx.objectStore(store).get(key);
        req.onsuccess = () => guarded(() => next(req.result));
      },
      set(store,key,value) { tx.objectStore(store).put(value,key); },
      result(value) { result = value; }
    };
    guarded(() => work(io));
  });
}

export async function openCareer({name='putt-putt-give-career', factory=globalThis.indexedDB} = {}) {
  if (!factory) throw new Error('Persistent career storage is unavailable on this origin');
  const db = await new Promise((resolve,reject) => {
    const request = factory.open(name,1);
    request.onupgradeneeded = () => {
      for (const store of STORES) request.result.createObjectStore(store);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  db.onversionchange = () => db.close();
  const read = (store,key) => transact(db,[store],'readonly', io => io.get(store,key,io.result));
  return {
    close: () => db.close(),
    async profile() { return readProfile(await read('profiles',PROFILE)); },
    round: id => read('rounds',id),
    dailyBoard: key => read('days',key),
    async importLegacy(legacyRecord) {
      if (legacyRecord?.schema !== 1) throw new RangeError('Expected an explicitly mapped v1 profile');
      const profile = readProfile(legacyRecord);
      return transact(db,['profiles'],'readwrite',io => io.get('profiles',PROFILE,raw => {
        if (raw !== undefined) throw new Error('A career already exists on this origin');
        io.set('profiles',PROFILE,profile); io.result(profile);
      }));
    },
    start({id=globalThis.crypto.randomUUID(),mode='stroke',started=Date.now(),course='richmond-princes-8'} = {}) {
      const candidate = createRound({id,mode,started,course});
      return transact(db,['rounds','profiles'],'readwrite',io => io.get('rounds',id,existing => {
        if (existing) {
          if (existing.mode !== mode || existing.course !== course) throw new Error('Round ID is already used for another mode');
          io.result(existing);
          return;
        }
        io.get('profiles',PROFILE,raw => {
          const profile = readProfile(raw);
          if (raw?.schema !== profile.schema) io.set('profiles',PROFILE,profile);
          io.set('rounds',id,candidate);
          io.result(candidate);
        });
      }));
    },
    shot(id,number,shot) {
      return transact(db,STORES,'readwrite',io => io.get('rounds',id,round => {
        if (!round) throw new Error('Unknown round ID');
        io.get('profiles',PROFILE,raw => {
          const profile = readProfile(raw);
          const commit = board => {
            const out = recordStroke(profile,round,board,number,shot);
            if (out.changed) {
              io.set('rounds',id,out.round);
              if (out.profile !== profile || raw?.schema !== profile.schema) io.set('profiles',PROFILE,out.profile);
              if (out.dayBoard !== board) io.set('days',out.dayBoard.key,out.dayBoard);
            }
            io.result(out);
          };
          if (round.daily && shot.status === 'Holed') io.get('days',round.daily.key,commit);
          else commit(undefined);
        });
      }));
    },
    shop(command) {
      return transact(db,['profiles'],'readwrite',io => io.get('profiles',PROFILE,raw => {
        const profile = readProfile(raw);
        const out = shopAction(profile,command);
        if (out.changed || raw?.schema !== profile.schema) io.set('profiles',PROFILE,out.profile);
        io.result(out);
      }));
    }
  };
}
