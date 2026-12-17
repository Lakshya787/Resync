import { Link } from "react-router-dom";
import Card from "../components/Card";
import Button from "../components/Button";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted text-foreground px-4">
      <div className="max-w-md w-full">
        <Card bgColor="bg-background" className="text-center space-y-4">
          <h1 className="text-5xl font-extrabold text-primary">404</h1>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight">
            Page Not Found
          </h2>
          <p className="text-foreground/70 font-medium">
            The page you are looking for does not exist.
          </p>
          <div className="flex gap-3 justify-center pt-2">
            <Link to="/">
              <Button variant="primary">Go Home</Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
