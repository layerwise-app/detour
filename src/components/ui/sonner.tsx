import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    theme="light"
    position="bottom-left"
    visibleToasts={2}
    mobileOffset={{ bottom: 132, left: 12, right: 12 }}
    icons={{ success: null, info: null, warning: null, error: null }}
    toastOptions={{ unstyled: true, duration: 7000, classNames: { toast: "note", actionButton: "note-action", closeButton: "note-close" } }}
    {...props}
  />
)

export { Toaster }
