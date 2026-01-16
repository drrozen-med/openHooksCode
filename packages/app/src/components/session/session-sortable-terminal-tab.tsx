import type { JSX } from "solid-js"
import { createSortable } from "@thisbeyond/solid-dnd"
import { IconButton } from "@opencode-ai/ui/icon-button"
import { Tabs } from "@opencode-ai/ui/tabs"
import { useTerminal, type LocalPTY } from "@/context/terminal"
import { createEffect, onCleanup, createSignal, Show } from "solid-js/web"
import { useToast } from "@opencode-ai/ui/context/toast"

const MAX_TITLE_LENGTH = 64
const MIN_TITLE_LENGTH = 1

export function SortableTerminalTab(props: { terminal: LocalPTY }): JSX.Element {
  const terminal = useTerminal()
  const sortable = createSortable(props.terminal.id)
  const toast = useToast()
  const [isEditing, setIsEditing] = createSignal(false)
  const [editValue, setEditValue] = createSignal(props.terminal.title || "Terminal")
  let inputRef: HTMLInputElement | undefined

  createEffect(() => {
    if (isEditing() && inputRef) {
      requestAnimationFrame(() => {
        inputRef?.focus()
        inputRef?.select()
      })
    }
  })

  onCleanup(() => {
    if (isEditing()) {
      handleSave()
    }
  })

  const handleDoubleClick = () => {
    setIsEditing(true)
    setEditValue(props.terminal.title)
  }

  const handleSave = async () => {
    const newTitle = editValue().trim()

    if (newTitle.length >= MIN_TITLE_LENGTH && newTitle.length <= MAX_TITLE_LENGTH && newTitle !== props.terminal.title) {
      try {
        await terminal.update({ id: props.terminal.id, title: newTitle })
        setIsEditing(false)
      } catch (error) {
        console.error("Failed to update terminal title:", error)
        toast.error("Failed to rename terminal. Please try again.")
        return
      }
    } else if (newTitle.length === 0) {
      toast.error("Terminal name cannot be empty")
    } else {
      setIsEditing(false)
    }
  }

  const handleCancel = () => {
    setEditValue(props.terminal.title)
    setIsEditing(false)
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      handleSave()
    } else if (e.key === "Escape") {
      e.preventDefault()
      handleCancel()
    }
  }

  return (
    <div use:sortable classList={{ "h-full": true, "opacity-0": sortable.isActiveDraggable }}>
      <div class="relative h-full" onDblClick={handleDoubleClick}>
        <Show
          when={isEditing()}
          fallback={
            <Tabs.Trigger
              value={props.terminal.id}
              closeButton={
                terminal.all().length > 1 && (
                  <IconButton icon="close" variant="ghost" onClick={() => terminal.close(props.terminal.id)} />
                )
              }
            >
              {props.terminal.title}
            </Tabs.Trigger>
          }
        >
          <input
            ref={inputRef}
            type="text"
            value={editValue()}
            onInput={(e) => setEditValue(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleSave}
            class="absolute inset-0 bg-inherit text-inherit border-none outline-none px-3"
            autoFocus
          />
        </Show>
      </div>
    </div>
  )
}
