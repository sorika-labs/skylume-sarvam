import { memo, useState, useCallback, type ReactNode } from 'react'
import type { Table as TableNode, PhrasingContent } from 'mdast'
import { copyText } from '../../utils/clipboard.js'
import { showToast } from '../base/toastState.js'
import styles from './GenerativeTable.module.css'

interface GenerativeTableProps {
  node: TableNode
  renderPhrasingContent: (nodes: PhrasingContent[]) => ReactNode
}

const CopyIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M4.5 2C3.67157 2 3 2.67157 3 3.5V10.5C3 11.3284 3.67157 12 4.5 12H5.5V11H4.5C4.22386 11 4 10.7761 4 10.5V3.5C4 3.22386 4.22386 3 4.5 3H9.5C9.77614 3 10 3.22386 10 3.5V4.5H11V3.5C11 2.67157 10.3284 2 9.5 2H4.5ZM6.5 4C5.67157 4 5 4.67157 5 5.5V12.5C5 13.3284 5.67157 14 6.5 14H11.5C12.3284 14 13 13.3284 13 12.5V5.5C13 4.67157 12.3284 4 11.5 4H6.5ZM6 5.5C6 5.22386 6.22386 5 6.5 5H11.5C11.7761 5 12 5.22386 12 5.5V12.5C12 12.7761 11.7761 13 11.5 13H6.5C6.22386 13 6 12.7761 6 12.5V5.5Z"
      fill="currentColor"
    />
  </svg>
)

const CheckIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M13.5 4.5L6.5 11.5L3 8"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

function extractCellText(nodes: PhrasingContent[]): string {
  return nodes
    .map((n) => {
      if ('value' in n && typeof n.value === 'string') {return n.value}
      if ('children' in n && Array.isArray(n.children)) {return extractCellText(n.children as PhrasingContent[])}
      return ''
    })
    .join('')
    .trim()
}

export const GenerativeTable = memo(function GenerativeTable({
  node,
  renderPhrasingContent,
}: GenerativeTableProps) {
  const [copied, setCopied] = useState(false)
  const headerRow = node.children[0]
  const dataRows = node.children.slice(1)
  const colCount = headerRow?.children.length || 0

  const handleCopy = useCallback(async () => {
    try {
      const csvLines: string[] = []
      for (const row of node.children) {
        const rowCells = row.children.map((c) => {
          const val = extractCellText(c.children).replace(/"/g, '""')
          return `"${val}"`
        })
        csvLines.push(rowCells.join(','))
      }
      const csvText = csvLines.join('\n')
      if (await copyText(csvText)) {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } else {
        showToast('Copy failed')
      }
    } catch {
      showToast('Copy failed')
    }
  }, [node])

  return (
    <div className={styles.tableContainer}>
      <button
        type="button"
        className={`${styles.copyAction} ${copied ? styles.copyActionSuccess : ''}`}
        onClick={handleCopy}
        title={copied ? 'Copied' : 'Copy table data'}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </button>

      <div className={styles.scrollArea}>
        <table className={styles.table}>
          {headerRow ? (
            <thead>
              <tr>
                {headerRow.children.map((cell, idx) => (
                  <th key={idx}>{renderPhrasingContent(cell.children)}</th>
                ))}
              </tr>
            </thead>
          ) : null}
          {dataRows.length > 0 ? (
            <tbody>
              {dataRows.map((row, rIdx) => {
                const curCols = row.children.length
                return (
                  <tr key={rIdx}>
                    {row.children.map((cell, cIdx) => (
                      <td key={cIdx}>{renderPhrasingContent(cell.children)}</td>
                    ))}
                    {Array.from({ length: Math.max(0, colCount - curCols) }).map((_, pIdx) => (
                      <td key={`pad_${pIdx}`} />
                    ))}
                  </tr>
                )
              })}
            </tbody>
          ) : null}
        </table>
      </div>
    </div>
  )
})
