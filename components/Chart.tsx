import * as React from "react";
import {
  Legend,
  ResponsiveContainer,
  Tooltip,
  type LegendPayload,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
   10	import styles from "./Chart.module.css";
   11	
   12	/** Maps each data key to a display label and color (exposed as `--color-<key>`). */
   13	export type ChartConfig = Record<string, { label?: React.ReactNode; color?: string }>;
   14	
   15	const ChartContext = React.createContext<ChartConfig | null>(null);
   16	
   17	function useChartConfig() {
   18	  const config = React.useContext(ChartContext);
   19	  if (!config) throw new Error("Chart components must be used inside <ChartContainer />");
   20	  return config;
   21	}
   22	
   23	type ChartContainerProps = React.ComponentProps<"div"> & {
   24	  config: ChartConfig;
   25	  /** A single Recharts chart element, e.g. <LineChart>. */
   26	  children: React.ReactElement;
   27	};
   28	
   29	export function ChartContainer({ config, className, style, children, ...props }: ChartContainerProps) {
   30	  // Expose config colors as CSS variables so series can use `var(--color-<key>)`.
   31	  const colorVars = Object.fromEntries(
   32	    Object.entries(config)
   33	      .filter(([, item]) => item.color)
   34	      .map(([key, item]) => [`--color-${key}`, item.color])
   35	  ) as React.CSSProperties;
   36	
   37	  return (
   38	    <ChartContext.Provider value={config}>
   39	      <div className={`${styles.container} ${className ?? ""}`} style={{ ...colorVars, ...style }} {...props}>
   40	        <ResponsiveContainer>{children}</ResponsiveContainer>
   41	      </div>
   42	    </ChartContext.Provider>
   43	  );
   44	}
   45	
   46	export const ChartTooltip = Tooltip;
   47	export const ChartLegend = Legend;
   48	
   49	/** Resolve the config entry and color for a payload item by its dataKey (or name). */
   50	function resolveItem(config: ChartConfig, item: { dataKey?: unknown; name?: unknown; color?: string }) {
   51	  const key = String(item.dataKey ?? item.name ?? "value");
   52	  const entry = config[key];
   53	  return {
   54	    key,
   55	    label: entry?.label ?? (item.name as React.ReactNode) ?? key,
   56	    color: entry?.color ? `var(--color-${key})` : item.color,
   57	  };
   58	}
   59	
   60	type ChartTooltipContentProps = Partial<TooltipContentProps<ValueType, NameType>> & {
   61	  hideLabel?: boolean;
   62	  hideIndicator?: boolean;
   63	  indicator?: "dot" | "line" | "dashed";
   64	  className?: string;
   65	};
   66	
   67	export function ChartTooltipContent({
   68	  active,
   69	  payload,
   70	  label,
   71	  labelFormatter,
   72	  formatter,
   73	  hideLabel = false,
   74	  hideIndicator = false,
   75	  indicator = "dot",
   76	  className,
   77	}: ChartTooltipContentProps) {
   78	  const config = useChartConfig();
   79	  if (!active || !payload?.length) return null;
   80	
   81	  const title = labelFormatter
   82	    ? labelFormatter(label, payload)
   83	    : (label !== undefined && config[String(label)]?.label) || label;
   84	
   85	  return (
   86	    <div className={`${styles.tooltip} ${className ?? ""}`}>
   87	      {!hideLabel && title !== undefined && title !== "" && (
   88	        <div className={styles.tooltipLabel}>{title}</div>
   89	      )}
   90	      <div className={styles.tooltipItems}>
   91	        {payload.map((item, index) => {
   92	          if (item.value == null) return null;
   93	          const { key, label: itemLabel, color } = resolveItem(config, item);
   94	          return (
   95	            <div key={key} className={styles.tooltipItem}>
   96	              {formatter ? (
   97	                formatter(item.value, item.name ?? key, item, index, payload)
   98	              ) : (
   99	                <>
  100	                  {!hideIndicator && (
  101	                    <span
  102	                      className={`${styles.indicator} ${styles[`indicator-${indicator}`]}`}
  103	                      style={{ "--indicator-color": color } as React.CSSProperties}
  104	                    />
  105	                  )}
  106	                  <span className={styles.tooltipItemLabel}>{itemLabel}</span>
  107	                  <span className={styles.tooltipItemValue}>
  108	                    {typeof item.value === "number" ? item.value.toLocaleString() : String(item.value)}
  109	                  </span>
  110	                </>
  111	              )}
  112	            </div>
  113	          );
  114	        })}
  115	      </div>
  116	    </div>
  117	  );
  118	}
  119	
  120	type ChartLegendContentProps = {
  121	  payload?: ReadonlyArray<LegendPayload>;
  122	  verticalAlign?: "top" | "middle" | "bottom";
  123	  className?: string;
  124	};
  125	
  126	export function ChartLegendContent({ payload, verticalAlign = "bottom", className }: ChartLegendContentProps) {
  127	  const config = useChartConfig();
  128	  if (!payload?.length) return null;
  129	
  130	  return (
  131	    <div className={`${styles.legend} ${styles[`legend-${verticalAlign}`] ?? ""} ${className ?? ""}`}>
  132	      {payload.map((item) => {
  133	        const { key, label, color } = resolveItem(config, { ...item, name: item.value });
  134	        return (
  135	          <div key={key} className={styles.legendItem}>
  136	            <span className={styles.legendItemIcon} style={{ backgroundColor: color }} />
  137	            {label}
  138	          </div>
  139	        );
  140	      })}
  141	    </div>
  142	  );
  143	}
  144	

