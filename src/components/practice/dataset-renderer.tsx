type Scalar = string | number | boolean | null;

function isScalar(value: unknown): value is Scalar {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function scalarText(value: Scalar) {
  return value === null ? "—" : String(value);
}

function DataTable({ headers, rows }: { headers: string[]; rows: Scalar[][] }) {
  return (
    <div role="region" aria-label="Dataset table, scroll horizontally for more" tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-[#eae9ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Question set dataset</caption>
        <thead className="bg-[#f8f7fd] text-[#55536b]"><tr>{headers.map((header, index) => <th key={`${header}-${index}`} scope="col" className="min-w-24 px-4 py-3 font-semibold">{header}</th>)}</tr></thead>
        <tbody className="divide-y divide-[#f0eff3]">{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3 text-[#686a7c]">{scalarText(cell)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function DatasetRenderer({ dataset }: { dataset: unknown }) {
  if (Array.isArray(dataset) && dataset.length === 0) {
    return <p className="text-sm text-[#686a7c]">The dataset is empty.</p>;
  }
  if (isRecord(dataset)) {
    const { columns, rows } = dataset;
    if (Array.isArray(columns) && Array.isArray(rows) && columns.length > 0 &&
        columns.every((column: unknown) => typeof column === "string") &&
        rows.every((row: unknown) => Array.isArray(row) && row.length === columns.length && row.every(isScalar))) {
      return <DataTable headers={columns} rows={rows} />;
    }
  }
  if (Array.isArray(dataset) && dataset.length > 0 && Array.isArray(dataset[0]) &&
      dataset[0].length > 0 && dataset.every((row: unknown) =>
        Array.isArray(row) && row.length === dataset[0].length && row.every(isScalar))) {
    const headers = dataset[0].map((_: unknown, index: number) => `Column ${index + 1}`);
    return <DataTable headers={headers} rows={dataset} />;
  }
  if (Array.isArray(dataset) && dataset.length > 0 && dataset.every(isRecord)) {
    const headers = [...new Set(dataset.flatMap((row) => Object.keys(row)))];
    if (headers.length > 0 && dataset.every((row) => Object.values(row).every(isScalar))) {
      return <DataTable headers={headers} rows={dataset.map((row) => headers.map((header) => isScalar(row[header]) ? row[header] : null))} />;
    }
  }
  if (Array.isArray(dataset) && dataset.length > 0 && dataset.every(isScalar)) {
    return <ul className="list-inside list-disc space-y-1.5 text-sm leading-6 text-[#686a7c]">{dataset.map((item, index) => <li key={index} className="break-words">{scalarText(item)}</li>)}</ul>;
  }
  return (
    <div>
      <p className="mb-2 text-xs text-[#686a7c]">This dataset is shown as structured text.</p>
      <pre className="max-w-full overflow-x-auto rounded-xl bg-[#f8f7fd] p-4 text-xs leading-6 break-all whitespace-pre-wrap text-[#55536b]">{JSON.stringify(dataset, null, 2)}</pre>
    </div>
  );
}
