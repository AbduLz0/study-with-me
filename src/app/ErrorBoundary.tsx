import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { Nib } from "@/components/companion/Nib";
import { useApp } from "@/stores/app";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid h-full place-content-center justify-items-center gap-4 p-8 text-center">
        <div className="size-28"><Nib mood="curious" /></div>
        <h1 className="text-xl">This page tripped over something.</h1>
        <p className="max-w-sm text-ink-2">Your slides, notes and progress are safe.</p>
        <Button tone="primary" onClick={() => { useApp.getState().go({ documentId: null, courseId: null }); this.setState({ failed: false }); }}>Back to my courses</Button>
      </main>
    );
  }
}
