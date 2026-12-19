import { useSearchParams } from 'react-router-dom';

/** The draft revision the editor of planos works on (`?cubicacion=`), or null for the manual takeoff. */
export function useEdicionRevisionId(): string | null {
  const [search] = useSearchParams();
  return search.get('cubicacion') || null;
}
