export type TooltipPlacement = 'top' | 'right' | 'bottom' | 'left'

export interface TooltipOptions {
  text: string
  placement?: TooltipPlacement
  openDelay?: number
  closeDelay?: number
  disabled?: boolean
}

export type TooltipBinding = string | TooltipOptions | null | undefined
