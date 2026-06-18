from django.urls import path
from . import views

urlpatterns = [
    path('system/', views.SystemInfoView.as_view(), name='system-info'),

    path('containers/', views.ContainerListView.as_view(), name='container-list'),
    path('containers/<str:container_id>/logs/', views.ContainerLogsView.as_view(), name='container-logs'),
    path('containers/<str:container_id>/<str:action>/', views.ContainerDetailView.as_view(), name='container-action'),

    path('images/', views.ImageListView.as_view(), name='image-list'),
    path('images/<str:image_id>/', views.ImageDetailView.as_view(), name='image-detail'),

    path('networks/', views.NetworkListView.as_view(), name='network-list'),
    path('volumes/', views.VolumeListView.as_view(), name='volume-list'),
]
