import { useSearchParams } from "react-router";

/**
 * One search parameter as state: its value, and a setter that writes it into the URL (or
 * drops it for null), keeping every other parameter. Each change is a history entry, so
 * Back undoes it, and a link reproduces it. An empty value (`?person=`) reads as none.
 */
export function useUrlParam(name: string): [string | null, (value: string | null) => void] {
  const [params, setParams] = useSearchParams();

  return [
    params.get(name) || null,
    (value) =>
      setParams((current) => {
        const next = new URLSearchParams(current);

        if (value === null) next.delete(name);
        else next.set(name, value);

        return next;
      }),
  ];
}
