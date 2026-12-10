"use client"

import { useQuery } from "@tanstack/react-query"
import {
	CartesianGrid,
	Line,
	LineChart,
	ReferenceArea,
	ReferenceLine,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts"
import { getMonthCashflow } from "@/features/dashboard/get-month-cashflow"
import {
	buildValueScale,
	type MonthCashflowDay,
} from "@/lib/engines/month-cashflow"
import { formatCurrency } from "@/types/finance"
import styles from "./dashboard-overview.module.css"

const LINE_COLOR = "#087d68"
const INCOME_COLOR = "#16703d"
const OUTFLOW_COLOR = "#c42d42"
const BUFFER_COLOR = "#a06424"

function formatDay(dateKey: string) {
	const [, month, day] = dateKey.split("-")
	return `${day}/${month}`
}

function formatSigned(cents: number) {
	return `${cents > 0 ? "+" : "−"}${formatCurrency(Math.abs(cents))}`
}

/** Ponto só nos dias com entrada ou saída: verde se sobrou, vermelho se faltou. */
function MovementDot({
	cx,
	cy,
	payload,
	visible,
}: {
	cx?: number
	cy?: number
	payload?: MonthCashflowDay
	visible: (day: MonthCashflowDay) => boolean
}) {
	const movements = payload?.entries.filter((entry) => !entry.transfer) ?? []
	if (cx == null || cy == null || !movements.length || !visible(payload!))
		return null
	const net = movements.reduce((total, entry) => total + entry.amount, 0)
	return (
		<circle
			cx={cx}
			cy={cy}
			r={4.5}
			fill={net >= 0 ? INCOME_COLOR : OUTFLOW_COLOR}
			stroke="#fff"
			strokeWidth={2}
		/>
	)
}

export function DashboardMonthCashflow({
	year,
	month,
}: {
	year: number
	month: number
}) {
	const query = useQuery({
		queryKey: ["dashboard", "month-cashflow", year, month],
		queryFn: async () => {
			const result = await getMonthCashflow(year, month)
			if (!result.success) throw new Error(result.error)
			return result.data
		},
	})
	const data = query.data
	const forecastDays = data?.days.filter((day) => day.forecast !== null) ?? []
	const hasActual = data?.days.some((day) => day.actual !== null) ?? false
	const movementDays =
		data?.days
			.map((day) => ({
				...day,
				entries: day.entries.filter((entry) => !entry.transfer),
			}))
			.filter((day) => day.entries.length > 0) ?? []
	const scale = buildValueScale([
		...(data?.days.flatMap((day) => [day.actual ?? 0, day.forecast ?? 0]) ??
			[]),
		data?.safetyBuffer ?? 0,
	])

	return (
		<section className={styles.section} aria-labelledby="month-cashflow-title">
			<div className={styles.sectionHeading}>
				<h2 id="month-cashflow-title">Entradas e saídas do mês</h2>
			</div>
			{query.isPending ? (
				<p role="status" className={styles.historyMessage}>
					Carregando gráfico…
				</p>
			) : query.isError || !data ? (
				<div className={styles.historyMessage} role="alert">
					<p>{query.error?.message}</p>
					<button
						type="button"
						className={styles.textLink}
						onClick={() => void query.refetch()}
					>
						Tentar novamente
					</button>
				</div>
			) : (
				<>
					<dl className={styles.cashflowStats}>
						{data.usable !== null && (
							<div>
								<dt>
									{data.usable >= 0
										? "Livre para usar no mês"
										: "Falta para fechar o mês"}
								</dt>
								<dd
									className={data.usable >= 0 ? styles.positive : styles.negative}
								>
									{formatCurrency(Math.abs(data.usable))}
								</dd>
							</div>
						)}
						<div>
							<dt>Entradas</dt>
							<dd>{formatCurrency(data.received + data.toReceive)}</dd>
							{data.toReceive > 0 && (
								<dd className={styles.cashflowDetail}>
									{formatCurrency(data.toReceive)} previstas
								</dd>
							)}
						</div>
						<div>
							<dt>Saídas</dt>
							<dd>{formatCurrency(data.spent + data.toSpend)}</dd>
							{data.toSpend > 0 && (
								<dd className={styles.cashflowDetail}>
									{formatCurrency(data.toSpend)} previstas
								</dd>
							)}
						</div>
						{data.endBalance !== null && (
							<div>
								<dt>Saldo no fim do mês</dt>
								<dd>{formatCurrency(data.endBalance)}</dd>
							</div>
						)}
					</dl>

					<div className={styles.historyLegend} aria-label="Legenda do gráfico">
						{hasActual && (
							<span>
								<i style={{ background: LINE_COLOR }} />
								Saldo em conta
							</span>
						)}
						{forecastDays.length > 0 && (
							<span>
								<i
									style={{
										background: `repeating-linear-gradient(90deg, ${LINE_COLOR} 0 5px, transparent 5px 8px)`,
									}}
								/>
								Previsto
							</span>
						)}
						{data.safetyBuffer > 0 && (
							<span>
								<i style={{ background: BUFFER_COLOR }} />
								Reserva de segurança
							</span>
						)}
						<span>
							<b style={{ background: INCOME_COLOR }} />
							Dia de entrada
						</span>
						<span>
							<b style={{ background: OUTFLOW_COLOR }} />
							Dia de saída
						</span>
					</div>

					<div className={styles.historyChart}>
						<ResponsiveContainer width="100%" height="100%">
							<LineChart
								data={data.days}
								margin={{ top: 12, right: 16, bottom: 8, left: 0 }}
								accessibilityLayer
							>
								<CartesianGrid
									stroke="#e0e9e6"
									vertical={false}
									strokeDasharray="3 3"
								/>
								{forecastDays.length > 1 && (
									<ReferenceArea
										x1={forecastDays[0].dateKey}
										x2={forecastDays[forecastDays.length - 1].dateKey}
										fill="#087d68"
										fillOpacity={0.06}
									/>
								)}
								<XAxis
									dataKey="dateKey"
									tickFormatter={(value: string) => value.slice(8)}
									tick={{ fill: "#536966", fontSize: 11 }}
									tickLine={false}
									axisLine={false}
									minTickGap={12}
								/>
								<YAxis
									width={78}
									domain={scale.domain}
									ticks={scale.ticks}
									allowDataOverflow
									tickFormatter={(value: number) =>
										formatCurrency(value).replace(",00", "")
									}
									tick={{ fill: "#536966", fontSize: 11 }}
									tickLine={false}
									axisLine={false}
								/>
								<ReferenceLine y={0} stroke="#93a8a2" />
								{data.safetyBuffer > 0 && (
									<ReferenceLine
										y={data.safetyBuffer}
										stroke={BUFFER_COLOR}
										strokeDasharray="2 4"
									/>
								)}
								<Tooltip
									content={({ active, payload }) => {
										const day = payload?.[0]?.payload as
											| MonthCashflowDay
											| undefined
										if (!active || !day) return null
										return (
											<div className={styles.historyTooltip}>
												<strong>{formatDay(day.dateKey)}</strong>
												<p>
													{day.actual !== null ? "Saldo" : "Saldo previsto"}:{" "}
													{formatCurrency(day.actual ?? day.forecast ?? 0)}
												</p>
												{day.entries.slice(0, 6).map((entry, index) => (
													<p key={index}>
														{entry.description}: {formatSigned(entry.amount)}
														{entry.transfer ? " (transferência)" : ""}
														{entry.planned ? " (previsto)" : ""}
													</p>
												))}
												{day.entries.length > 6 && (
													<p>e mais {day.entries.length - 6}</p>
												)}
											</div>
										)
									}}
								/>
								<Line
									type="stepAfter"
									dataKey="actual"
									stroke={LINE_COLOR}
									strokeWidth={2}
									dot={(props) => (
										<MovementDot
											key={props.key}
											cx={props.cx}
											cy={props.cy}
											payload={props.payload}
											visible={(day) => day.actual !== null}
										/>
									)}
									isAnimationActive={false}
								/>
								<Line
									type="stepAfter"
									dataKey="forecast"
									stroke={LINE_COLOR}
									strokeWidth={2}
									strokeDasharray="6 4"
									dot={(props) => (
										<MovementDot
											key={props.key}
											cx={props.cx}
											cy={props.cy}
											payload={props.payload}
											visible={(day) => day.actual === null}
										/>
									)}
									isAnimationActive={false}
								/>
							</LineChart>
						</ResponsiveContainer>
					</div>

					<p className={styles.goalNote}>
						Considera só as contas fora de investimento e o que já está lançado,
						incluindo parcelas de dívida. Transferências, como aportes e
						resgates, mudam o saldo mas não contam como entrada ou saída.
						{data.usable !== null &&
							data.lowestDateKey &&
							` O valor livre é o menor saldo previsto (${formatDay(data.lowestDateKey)}) menos a reserva de segurança.`}
					</p>

					{movementDays.length > 0 && (
						<details className={styles.historyDetails}>
							<summary>Ver entradas e saídas por dia</summary>
							<div className={styles.tableScroll}>
								<table className={styles.historyTable}>
									<caption className="sr-only">
										Entradas e saídas do mês por dia
									</caption>
									<thead>
										<tr>
											<th scope="col">Dia</th>
											<th scope="col">Lançamento</th>
											<th scope="col">Valor</th>
										</tr>
									</thead>
									<tbody>
										{movementDays.flatMap((day) =>
											day.entries.map((entry, index) => (
												<tr key={`${day.dateKey}-${index}`}>
													<th scope="row">{formatDay(day.dateKey)}</th>
													<td>
														{entry.description}
														{entry.planned ? " (previsto)" : ""}
													</td>
													<td>{formatSigned(entry.amount)}</td>
												</tr>
											)),
										)}
									</tbody>
								</table>
							</div>
						</details>
					)}
				</>
			)}
		</section>
	)
}
