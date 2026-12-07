/** Workspace skeleton shown while documents load. */
export default function Loading() {
  return (
    <div className="min-h-dvh md:flex" aria-busy="true">
      <p role="status" className="sr-only">
        Loading documents
      </p>
      <div className="h-36 border-b border-line bg-sunk md:h-dvh md:w-64 md:shrink-0 md:border-r md:border-b-0" />
      <div className="flex-1 px-4 py-8 sm:px-8 md:px-12 md:py-12">
        <div className="mx-auto max-w-5xl">
          <div className="h-9 w-56 rounded-md bg-sunk" />
          <div className="mt-3 h-4 w-80 max-w-full rounded-sm bg-sunk" />
          <ul className="mt-10 divide-y divide-line border-y border-line">
            {[72, 56, 64, 48, 60].map((width, i) => (
              <li key={i} className="flex items-center gap-6 py-4">
                <div className="h-5 rounded-sm bg-sunk" style={{ width: `${width}%` }} />
                <div className="ml-auto hidden h-4 w-32 rounded-sm bg-sunk md:block" />
                <div className="hidden h-4 w-20 rounded-sm bg-sunk md:block" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
