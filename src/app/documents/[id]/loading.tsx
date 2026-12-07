export default function DocumentLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-paper" aria-busy="true">
      <span className="sr-only" role="status">
        Loading document…
      </span>
      <div aria-hidden className="border-b border-line">
        <div className="flex items-center gap-3 px-3 pb-1 pt-2.5 sm:px-4">
          <div className="size-9 rounded-md bg-sunk" />
          <div className="h-6 w-48 max-w-[50%] rounded-sm bg-sunk" />
          <div className="ml-auto h-8 w-20 rounded-md bg-sunk" />
        </div>
        <div className="flex gap-2 px-3 py-1.5 sm:px-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="size-8 rounded-md bg-sunk" />
          ))}
        </div>
      </div>
      <div aria-hidden className="flex-1 sm:px-6 sm:py-10">
        <div className="mx-auto w-full max-w-[816px] space-y-4 border-line bg-surface px-5 py-8 shadow-page sm:rounded-sm sm:border sm:px-12 sm:py-12 lg:px-16 lg:py-14">
          <div className="h-8 w-2/3 rounded-sm bg-sunk" />
          <div className="h-4 w-11/12 rounded-sm bg-sunk" />
          <div className="h-4 w-full rounded-sm bg-sunk" />
          <div className="h-4 w-9/12 rounded-sm bg-sunk" />
        </div>
      </div>
    </div>
  );
}
