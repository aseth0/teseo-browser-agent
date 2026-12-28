// How each room is shown (rooms/views), kept up to date.
import { useEffect, useState } from 'react';
import { loadRoomViews, onRoomViewsChanged, type RoomViews } from '../rooms/views';

export function useRoomViews(): RoomViews {
  const [views, setViews] = useState<RoomViews>({ rooms: {} });
  useEffect(() => {
    let current = true;
    const read = () => void loadRoomViews().then((v) => current && setViews(v), (e) => console.error('[room views]', e));
    read();
    const off = onRoomViewsChanged(read);
    return () => {
      current = false;
      off();
    };
  }, []);
  return views;
}
