import type { ColumnDef } from "@tanstack/react-table";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InboxIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { StatCard } from "@/components/dashboard/stat-card";
import {
  DataTable,
  DataTableColumnHeader,
  FilterDropdown,
  SearchInput,
  useDataTable,
} from "@/components/data-table";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { ServiceStatusBadge, StatusBadge } from "@/components/feedback/status-badge";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { renderWithProviders } from "../setup/render";

describe("feedback components", () => {
  it("EmptyState renders title, description and action", () => {
    render(
      <EmptyState
        icon={InboxIcon}
        title="Nothing here"
        description="Add something"
        action={<button>Add</button>}
      />,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });
  it("ErrorState is announced and retries", async () => {
    const onRetry = vi.fn();
    renderWithProviders(<ErrorState onRetry={onRetry} reference="abc123" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByText("Reference: abc123")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
  it("LoadingSkeleton is an accessible busy region", () => {
    render(<LoadingSkeleton variant="table" label="Loading jobs" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading jobs")).toBeInTheDocument();
  });
  it("StatusBadge always includes a text label (not color-only)", () => {
    renderWithProviders(
      <>
        <StatusBadge tone="success" label="Active" />
        <ServiceStatusBadge status="ready_for_collection" />
      </>,
      { locale: "te" },
    );
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("తీసుకెళ్లడానికి సిద్ధం")).toBeInTheDocument();
  });
  it("StatCard shows label, value and hint", () => {
    render(
      <StatCard label="Active Service Jobs" value={0} icon={InboxIcon} hint="No records yet" />,
    );
    expect(screen.getByText("Active Service Jobs")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });
  it("ConfirmDialog confirms and closes", async () => {
    const onConfirm = vi.fn();
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Delete?"
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={onConfirm}
          destructive
        />
      );
    }
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

interface Row {
  id: string;
  name: string;
  score: number;
}
const rows: Row[] = Array.from({ length: 23 }, (_, i) => ({
  id: String(i),
  name: `Item ${String(i).padStart(2, "0")}`,
  score: (i * 7) % 23,
}));
const columns: ColumnDef<Row, unknown>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
    meta: { label: "Name" },
  },
  {
    id: "score",
    accessorKey: "score",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Score" />,
    meta: { label: "Score" },
  },
];

function TableHost({ data = rows }: { data?: Row[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(
    () => data.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())),
    [data, q],
  );
  const table = useDataTable({ data: filtered, columns, getRowId: (r) => r.id });
  return (
    <>
      <SearchInput value={q} onValueChange={setQ} placeholder="Search items" />
      <DataTable
        table={table}
        hasData={data.length > 0}
        emptyState={<p>Empty data</p>}
        noResults={<p>No matches</p>}
      />
    </>
  );
}

describe("DataTable", () => {
  it("paginates 10 rows per page", async () => {
    const user = userEvent.setup();
    renderWithProviders(<TableHost />);
    expect(screen.getAllByTestId("data-row")).toHaveLength(10);
    expect(screen.getByTestId("pagination-range")).toHaveTextContent("Showing 1–10 of 23");
    await user.click(screen.getByTestId("pagination-next"));
    await user.click(screen.getByTestId("pagination-next"));
    expect(screen.getAllByTestId("data-row")).toHaveLength(3);
    expect(screen.getByTestId("pagination-page")).toHaveTextContent("Page 3 of 3");
  });
  it("sorts by column and exposes aria-sort", async () => {
    const user = userEvent.setup();
    renderWithProviders(<TableHost />);
    await user.click(screen.getByRole("button", { name: "Sort by Score" }));
    expect(screen.getByRole("columnheader", { name: /Score/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(within(screen.getAllByTestId("data-row")[0]!).getAllByRole("cell")[1]).toHaveTextContent(
      "0",
    );
    await user.click(screen.getByRole("button", { name: "Sort by Score" }));
    expect(screen.getByRole("columnheader", { name: /Score/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(within(screen.getAllByTestId("data-row")[0]!).getAllByRole("cell")[1]).toHaveTextContent(
      "22",
    );
  });
  it("search filters rows and shows a no-results state", async () => {
    const user = userEvent.setup();
    renderWithProviders(<TableHost />);
    await user.type(screen.getByPlaceholderText("Search items"), "Item 1");
    expect(screen.getAllByTestId("data-row")).toHaveLength(10);
    await user.clear(screen.getByPlaceholderText("Search items"));
    await user.type(screen.getByPlaceholderText("Search items"), "zzz");
    expect(screen.getByText("No matches")).toBeInTheDocument();
  });
  it("renders the empty state when there is no data", () => {
    renderWithProviders(<TableHost data={[]} />);
    expect(screen.getByText("Empty data")).toBeInTheDocument();
  });
});

describe("FilterDropdown", () => {
  it("toggles options and reports selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <FilterDropdown
        label="Status"
        options={[
          { value: "a", label: "Alpha" },
          { value: "b", label: "Beta" },
        ]}
        selected={["a"]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("button", { name: /Status/ })).toHaveTextContent("1");
    await user.click(screen.getByRole("button", { name: /Status/ }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith(["a", "b"]);
  });
});
