// The Agents Panel's projects (projects/store), kept up to date.
import { useEffect, useState } from 'react';
import { listProjects, onProjectsChanged, type Project } from '../projects/store';

export function useProjects(): Project[] {
  const [list, setList] = useState<Project[]>([]);
  useEffect(() => {
    let current = true;
    const read = () => void listProjects().then((l) => current && setList(l), (e) => console.error('[projects]', e));
    read();
    const off = onProjectsChanged(read);
    return () => {
      current = false;
      off();
    };
  }, []);
  return list;
}
