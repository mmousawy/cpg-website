'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
  onError: () => void;
};

type State = { failed: boolean };

/**
 * If WebGPURenderer init or first frame throws after the capability probe,
 * fall back to the WebGL live-view path.
 */
export default class ThinLensSensorWebGPUErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError();
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}
