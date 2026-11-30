/**
 * Error boundary: a render error in one part of the tree shows a message
 * instead of blanking the whole app.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logger } from '../../utils/logger';
import { ErrorFallback } from './ErrorFallback';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** `page` replaces the whole screen and offers a reload; `widget` is a small card */
  variant?: 'page' | 'widget';
  /** When this value changes, a shown error is cleared and the children render again */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error('Render error caught by ErrorBoundary:', error, info.componentStack);
  }

  componentDidUpdate(previous: ErrorBoundaryProps): void {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    const { children, variant = 'widget' } = this.props;
    return this.state.hasError
      ? <ErrorFallback variant={variant} onRetry={this.handleRetry} />
      : children;
  }
}
