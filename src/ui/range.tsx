import { addDays, localDate } from '../domain/dates.ts'
import { Segmented } from './kit.tsx'

export const RANGES = [[7, '1W'], [30, '1M'], [90, '3M'], [182, '6M'], [365, '1Y'], [0, 'All']] as const
export type Range = (typeof RANGES)[number][0]
export const fromDate = (r: Range) => (r ? addDays(localDate(), 1 - r) : '')
export const RangePicker = ({ value, onChange }: { value: Range; onChange: (r: Range) => void }) => <Segmented label="Time range" value={value} onChange={onChange} options={RANGES} className="[&>button]:num [&>button]:!px-0" />
