import * as React from "react";
import { Button, Card, SearchInput, SegmentedControl, type SegmentedOption } from "../primitives.tsx";

export interface SearchFilterBarProps {
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly placeholder?: string;
  readonly searchAriaLabel?: string;
  readonly filterValue: string;
  readonly onFilterChange: (next: string) => void;
  readonly filterOptions: readonly SegmentedOption[];
  readonly filterAriaLabel?: string;
  readonly defaultFilterValue?: string;
  readonly className?: string;
}

export function SearchFilterBar({
  query,
  onQueryChange,
  placeholder = "Search...",
  searchAriaLabel = "Search items",
  filterValue,
  onFilterChange,
  filterOptions,
  filterAriaLabel = "Filter category",
  defaultFilterValue,
  className,
}: SearchFilterBarProps): React.JSX.Element {
  const showReset = Boolean(query.trim()) || (defaultFilterValue !== undefined && filterValue !== defaultFilterValue);

  return (
    <Card className={className ? `gl-pe-filter-bar ${className}` : "gl-pe-filter-bar"}>
      <SearchInput
        value={query}
        onValueChange={onQueryChange}
        placeholder={placeholder}
        ariaLabel={searchAriaLabel}
      />
      <SegmentedControl
        value={filterValue}
        onValueChange={onFilterChange}
        options={filterOptions}
        ariaLabel={filterAriaLabel}
      />
      {showReset ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onQueryChange("");
            if (defaultFilterValue !== undefined) onFilterChange(defaultFilterValue);
          }}
        >
          Reset
        </Button>
      ) : null}
    </Card>
  );
}
