export type ToastType = 'info' | 'success' | 'error' | 'warning';

export interface Toast {
    id: string;
    message: string;
    type: ToastType;
    duration?: number;
}

class ToastState {
    toasts = $state<Toast[]>([]);
    private letzteNr = 0;

    /** duration 0 = bleibt stehen, bis jemand die Meldung schliesst. */
    add(message: string, type: ToastType = 'info', duration: number = 5000) {
        // Fortlaufend statt crypto.randomUUID(): Das fehlt in manchen Umgebungen, und eine
        // Meldung darf nicht daran scheitern, dass der Browser ohnehin schon etwas verweigert.
        const id = String(++this.letzteNr);
        this.toasts.push({ id, message, type, duration });
        
        if (duration > 0) {
            setTimeout(() => {
                this.remove(id);
            }, duration);
        }
    }

    remove(id: string) {
        this.toasts = this.toasts.filter(t => t.id !== id);
    }
}

export const toastState = new ToastState();
