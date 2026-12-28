// The Agents Panel's rooms (rooms/store), kept up to date.
import { useEffect, useState } from 'react';
import { listRooms, onRoomsChanged, type Room } from '../rooms/store';

export function useRooms(): Room[] {
  const [list, setList] = useState<Room[]>([]);
  useEffect(() => {
    let current = true;
    const read = () => void listRooms().then((l) => current && setList(l), (e) => console.error('[rooms]', e));
    read();
    const off = onRoomsChanged(read);
    return () => {
      current = false;
      off();
    };
  }, []);
  return list;
}
