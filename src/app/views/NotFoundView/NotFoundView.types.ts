/** Lo que `useNotFoundView` entrega a la vista: textos ya traducidos y la acción. */
export interface NotFoundViewModel {
  title: string;
  body: string;
  action: string;
  goHome: () => void;
}
