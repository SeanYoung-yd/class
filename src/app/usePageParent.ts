import { useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router-dom';

export type SetPageParent = (path: string | undefined) => void;

export function usePageParent(path: string | undefined) {
  const { setPageParent } = useOutletContext<{ setPageParent: SetPageParent }>();
  useLayoutEffect(() => {
    setPageParent(path);
    return () => setPageParent(undefined);
  }, [path, setPageParent]);
}
