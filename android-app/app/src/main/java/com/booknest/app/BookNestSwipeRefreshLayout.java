package com.booknest.app;

import android.content.Context;
import android.util.AttributeSet;
import android.view.MotionEvent;
import android.view.ViewConfiguration;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

/**
 * SwipeRefreshLayout that yields horizontal drag gestures cleanly to the BookNest
 * web carousels, swipe action cards, and slide panels while preserving pull-to-refresh.
 */
public class BookNestSwipeRefreshLayout extends SwipeRefreshLayout {
    private final int touchSlop;
    private float startX;
    private float startY;
    private boolean isHorizontalDrag;

    public BookNestSwipeRefreshLayout(@NonNull Context context) {
        this(context, null);
    }

    public BookNestSwipeRefreshLayout(@NonNull Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
        this.touchSlop = ViewConfiguration.get(context).getScaledTouchSlop();
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent ev) {
        switch (ev.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                startX = ev.getX();
                startY = ev.getY();
                isHorizontalDrag = false;
                break;
            case MotionEvent.ACTION_MOVE:
                if (isHorizontalDrag) {
                    return false;
                }
                float dx = Math.abs(ev.getX() - startX);
                float dy = Math.abs(ev.getY() - startY);
                if (dx > touchSlop && dx > dy) {
                    isHorizontalDrag = true;
                    return false;
                }
                break;
            case MotionEvent.ACTION_CANCEL:
            case MotionEvent.ACTION_UP:
                isHorizontalDrag = false;
                break;
        }
        return super.onInterceptTouchEvent(ev);
    }
}
