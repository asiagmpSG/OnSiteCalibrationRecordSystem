/** A red message box; shows nothing when there is no message. */
export default function ErrorBox({ message }) {
  if (!message) return null;
  return <div className="error-box">{message}</div>;
}
