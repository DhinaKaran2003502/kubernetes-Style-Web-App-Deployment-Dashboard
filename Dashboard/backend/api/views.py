"""
REST API views for the K8s-style Docker Dashboard.
"""

import json
import logging
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from . import docker_service as ds

logger = logging.getLogger(__name__)


def json_body(request):
    try:
        return json.loads(request.body)
    except:
        return {}


@method_decorator(csrf_exempt, name='dispatch')
class SystemInfoView(View):
    def get(self, request):
        return JsonResponse(ds.get_system_info())


@method_decorator(csrf_exempt, name='dispatch')
class ContainerListView(View):
    def get(self, request):
        all_c = request.GET.get('all', 'true').lower() == 'true'
        return JsonResponse(ds.list_containers(all_containers=all_c))

    def post(self, request):
        """Deploy a new container."""
        data = json_body(request)
        result = ds.deploy_container(data)
        status = 201 if result.get('success') else 400
        return JsonResponse(result, status=status)


@method_decorator(csrf_exempt, name='dispatch')
class ContainerDetailView(View):
    def post(self, request, container_id, action):
        valid_actions = ['start', 'stop', 'restart', 'pause', 'unpause', 'remove']
        if action not in valid_actions:
            return JsonResponse({"error": f"Invalid action. Choose from: {valid_actions}"}, status=400)
        result = ds.container_action(container_id, action)
        status = 200 if result.get('success') else 400
        return JsonResponse(result, status=status)


@method_decorator(csrf_exempt, name='dispatch')
class ContainerLogsView(View):
    def get(self, request, container_id):
        lines = int(request.GET.get('lines', 100))
        return JsonResponse(ds.get_container_logs(container_id, lines))


@method_decorator(csrf_exempt, name='dispatch')
class ImageListView(View):
    def get(self, request):
        return JsonResponse(ds.list_images())

    def post(self, request):
        """Pull an image."""
        data = json_body(request)
        image = data.get('image')
        if not image:
            return JsonResponse({"error": "image field required"}, status=400)
        result = ds.pull_image(image)
        status = 200 if result.get('success') else 400
        return JsonResponse(result, status=status)


@method_decorator(csrf_exempt, name='dispatch')
class ImageDetailView(View):
    def delete(self, request, image_id):
        force = request.GET.get('force', 'false').lower() == 'true'
        result = ds.remove_image(image_id, force=force)
        status = 200 if result.get('success') else 400
        return JsonResponse(result, status=status)


@method_decorator(csrf_exempt, name='dispatch')
class NetworkListView(View):
    def get(self, request):
        return JsonResponse(ds.list_networks())


@method_decorator(csrf_exempt, name='dispatch')
class VolumeListView(View):
    def get(self, request):
        return JsonResponse(ds.list_volumes())
